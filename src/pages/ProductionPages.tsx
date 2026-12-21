import React, { useEffect, useMemo, useState } from 'react';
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
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { ConfirmModal, TraceabilityModal } from '../components/ui/EntityExtensions.tsx';

function currentMonthCode(offsetMonths = 0): string {
  const d = new Date();
  d.setMonth(d.getMonth() + offsetMonths);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const PROGRESS_STAGES = [
  { value: 'BODY_WELDING', label: 'Pengelasan Bodi' },
  { value: 'PAINTING', label: 'Pengecatan' },
  { value: 'FINAL_ASSEMBLY', label: 'Perakitan Akhir' },
  { value: 'QUALITY_INSPECTION', label: 'Inspeksi Mutu' },
];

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
    demandPlanId: '',
    factoryId: '',
    capacityScenarioId: '',
    periodCode: currentMonthCode(0),
    lines: [{ modelId: '', monthCode: currentMonthCode(0), plannedQty: 40 }],
  });
  const [factoryForm, setFactoryForm] = useState({
    factoryCode: '',
    factoryName: '',
    regionId: '',
    locationLabel: '',
    processScope: 'Perakitan Akhir & Lini Hibrida',
  });
  const [capForm, setCapForm] = useState({
    scenarioCode: '',
    factoryId: '',
    modelId: '',
    periodCode: currentMonthCode(1),
    capacityUnits: 600,
    shiftsPerDay: 2,
  });
  const [bomForm, setBomForm] = useState({
    modelId: '',
    revision: 'REV-B',
    effectiveFrom: todayIso(),
    activateImmediately: false,
    items: [{ partId: '', qtyPerUnit: 2 }],
  });

  useEffect(() => {
    if (detailPlanId) setSection('plans');
    else if (detailMrpId) setSection('mrp');
    else setSection(initialSection);
  }, [detailPlanId, detailMrpId, initialSection]);

  const load = () => {
    apiFetch('/production/workspace').then(setWs).catch(() => {});
    apiFetch('/production/attainment').then(setAttainment).catch(() => {});
    apiFetch<any>('/demand/plans')
      .then((res) => setDemandPlans(Array.isArray(res) ? res : res?.items || []))
      .catch(() => {});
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

  const defaultRawWarehouseId = useMemo(() => {
    const whs = master?.warehouses || [];
    const raw = whs.find((w: any) => w.warehouse_type === 'RAW_MATERIAL');
    const mixed = whs.find((w: any) => w.warehouse_type === 'MIXED');
    return raw?.warehouse_id || mixed?.warehouse_id || whs[0]?.warehouse_id || '';
  }, [master]);

  // Sync dynamic defaults from loaded workspace & master data
  useEffect(() => {
    const releasedDp =
      demandPlans.find((d) => d.status === 'RELEASED_TO_PRODUCTION') || demandPlans[0];
    const firstFac = ws?.factories?.[0]?.factory_id || '';
    const firstCap = ws?.capacityScenarios?.[0]?.scenario_id || '';
    const firstModel = master?.models?.[0]?.model_id || '';
    const firstPart = master?.parts?.[0]?.part_id || '';
    const firstRegion = master?.regions?.[0]?.region_id || '';

    setPlanForm((prev) => {
      const dpValid = demandPlans.some((d) => d.demand_plan_id === prev.demandPlanId);
      const facValid = (ws?.factories || []).some((f: any) => f.factory_id === prev.factoryId);
      const capValid = (ws?.capacityScenarios || []).some((c: any) => c.scenario_id === prev.capacityScenarioId);
      const linesValid = prev.lines.every((l) => (master?.models || []).some((m: any) => m.model_id === l.modelId));
      if (dpValid && facValid && capValid && linesValid) return prev;
      return {
        ...prev,
        demandPlanId: dpValid ? prev.demandPlanId : releasedDp?.demand_plan_id || prev.demandPlanId,
        factoryId: facValid ? prev.factoryId : firstFac || prev.factoryId,
        capacityScenarioId: capValid ? prev.capacityScenarioId : firstCap || prev.capacityScenarioId,
        lines: prev.lines.map((l) => ({
          ...l,
          modelId: (master?.models || []).some((m: any) => m.model_id === l.modelId)
            ? l.modelId
            : firstModel || l.modelId,
        })),
      };
    });

    setFactoryForm((prev) => {
      if ((master?.regions || []).some((r: any) => r.region_id === prev.regionId)) return prev;
      return { ...prev, regionId: firstRegion || prev.regionId };
    });

    setCapForm((prev) => {
      const facValid = (ws?.factories || []).some((f: any) => f.factory_id === prev.factoryId);
      const modValid = (master?.models || []).some((m: any) => m.model_id === prev.modelId);
      if (facValid && modValid) return prev;
      return {
        ...prev,
        factoryId: facValid ? prev.factoryId : firstFac || prev.factoryId,
        modelId: modValid ? prev.modelId : firstModel || prev.modelId,
      };
    });

    setBomForm((prev) => {
      const modValid = (master?.models || []).some((m: any) => m.model_id === prev.modelId);
      const itemsValid = prev.items.every((i) => (master?.parts || []).some((p: any) => p.part_id === i.partId));
      if (modValid && itemsValid) return prev;
      return {
        ...prev,
        modelId: modValid ? prev.modelId : firstModel || prev.modelId,
        items: prev.items.map((i) => ({
          ...i,
          partId: (master?.parts || []).some((p: any) => p.part_id === i.partId) ? i.partId : firstPart || i.partId,
        })),
      };
    });
  }, [ws, master, demandPlans]);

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
      setMsg({ tone: 'success', text: 'Rencana produksi berhasil dibuat dari rencana permintaan dirilis.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat rencana produksi.' });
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
      setMsg({ tone: 'success', text: 'Rencana produksi berhasil diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui rencana produksi.' });
    }
  };

  const transitionPlan = async (planId: string, action: string) => {
    setMsg(null);
    try {
      await apiFetch(`/production/plans/${planId}/transition`, {
        method: 'POST',
        body: { action },
      });
      setMsg({ tone: 'success', text: `Status rencana produksi diperbarui (${formatDomainToken(action)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Transisi rencana produksi gagal.' });
    }
  };

  const handleCreateFactory = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/production/factories', { method: 'POST', body: factoryForm });
      setFactoryModal(false);
      setFactoryForm((prev) => ({ ...prev, factoryCode: '', factoryName: '', locationLabel: '' }));
      setMsg({ tone: 'success', text: 'Pabrik manufaktur berhasil ditambahkan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menambah pabrik.' });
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
      setMsg({ tone: 'success', text: 'Data pabrik berhasil diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui data pabrik.' });
    }
  };

  const handleCreateCapacity = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/production/capacity-scenarios', {
        method: 'POST',
        body: {
          ...capForm,
          capacityUnits: Number(capForm.capacityUnits),
          shiftsPerDay: Number(capForm.shiftsPerDay),
        },
      });
      setCapModal(false);
      setCapForm((prev) => ({ ...prev, scenarioCode: '' }));
      setMsg({ tone: 'success', text: 'Skenario kapasitas berhasil ditambahkan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menambah skenario kapasitas.' });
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
      setMsg({ tone: 'success', text: 'Skenario kapasitas berhasil diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui skenario kapasitas.' });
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
      setMsg({ tone: 'success', text: 'Revisi BOM berhasil disimpan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat revisi BOM.' });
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
      setMsg({ tone: 'success', text: 'Komponen BOM draf berhasil diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui komponen BOM.' });
    }
  };

  const handleActivateBom = async (bomId: string) => {
    setMsg(null);
    try {
      await apiFetch(`/production/boms/${bomId}/activate`, { method: 'POST' });
      setMsg({ tone: 'success', text: 'Revisi BOM diaktifkan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengaktifkan BOM.' });
    }
  };

  const handleRunMrp = async (productionPlanId: string) => {
    setMsg(null);
    try {
      const res = await apiFetch<any>('/production/mrp-runs', {
        method: 'POST',
        body: { productionPlanId, warehouseId: defaultRawWarehouseId || undefined },
      });
      setMrpDetail(res.result);
      setMsg({ tone: 'success', text: `Perhitungan MRP ${res.result.run_number} selesai.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menjalankan perhitungan MRP.' });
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
          notes: `Pemenuhan kekurangan MRP untuk ${reqRow.part_code}`,
          lines: [
            {
              partId: reqRow.part_id,
              warehouseId: defaultRawWarehouseId,
              materialRequirementId: reqRow.requirement_id,
              quantity: Math.ceil(reqRow.net_requirement),
              needByDate: reqRow.need_by_date,
            },
          ],
        },
      });
      setMsg({ tone: 'success', text: `Permintaan pembelian (PR) untuk ${reqRow.part_code} berhasil diajukan.` });
      apiFetch(`/production/mrp-runs/${mrpDetail.mrp_run_id}`).then(setMrpDetail);
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat PR kekurangan material.' });
    }
  };

  if (!ws) return <LoadingState />;

  const mrpRows = (mrpDetail?.requirements || []).filter((r: any) =>
    section === 'shortages' ? r.status === 'SHORTAGE' || r.status === 'ON_ORDER' : true
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Perencanaan Produksi & MRP"
        help="Hanya rencana permintaan berstatus Dirilis ke Produksi yang dapat dijadwalkan ke pabrik. MRP menghitung kebutuhan bersih komponen dari BOM aktif (termasuk scrap factor), stok gudang tersedia, PO terkonfirmasi, dan safety stock."
        actions={
          hasPermission('production.write') && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="secondary" onClick={() => setFactoryModal(true)}>
                <Plus className="w-4 h-4" /> Pabrik
              </Button>
              <Button variant="secondary" onClick={() => setCapModal(true)}>
                <Plus className="w-4 h-4" /> Kapasitas
              </Button>
              <Button variant="secondary" onClick={() => setBomModal(true)}>
                <Plus className="w-4 h-4" /> Revisi BOM
              </Button>
              <Button variant="primary" onClick={() => setPlanModal(true)}>
                <Plus className="w-4 h-4" /> Rencana Produksi
              </Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'overview', label: 'Semua Produksi' },
          { key: 'plans', label: 'Rencana Produksi' },
          { key: 'mrp', label: 'Hasil MRP' },
          { key: 'shortages', label: 'Kekurangan Material' },
          { key: 'bom', label: 'Struktur BOM' },
          { key: 'factories', label: 'Pabrik & Kapasitas' },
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

      {section === 'overview' && attainment?.syntheticSummary && (() => {
        const officialSeries = attainment.publicReferenceContext?.series || [];
        const operationalSeries = attainment.operationalProductionContext?.series || [];
        const hasOfficialSeries = officialSeries.length > 0;
        const refSeries = hasOfficialSeries ? officialSeries : operationalSeries;
        const hasManualRef = !hasOfficialSeries && refSeries.some((s: any) => s.source_document_code === 'USER-INPUT');
        const refProvenance = hasOfficialSeries ? 'REAL_PUBLIC' : hasManualRef ? 'OPERATIONAL' : 'SYNTHETIC';
        const refHelp = hasOfficialSeries
          ? 'Data produksi bulanan global resmi Toyota sebagai pembanding terpisah; tidak pernah dijumlahkan dengan order manufaktur operasional.'
          : 'Seri produksi bulanan global dari data operasional/simulasi (input pengguna menimpa baseline awal; terpisah dari order produksi pabrik). Impor workbook resmi untuk menampilkan data publik.';

        return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3">
            <KpiCard
              label="Capaian Produksi (Attainment)"
              value={`${attainment.syntheticSummary.attainmentPct ?? 0}%`}
              meta={`${formatNumber(attainment.syntheticSummary.totalCompletedQty)} / ${formatNumber(attainment.syntheticSummary.totalPlannedQty)} unit selesai`}
              help="Rasio unit selesai terhadap total target pada seluruh order produksi aktif (tidak dibatalkan)."
              provenance="SYNTHETIC"
              tone="blue"
            />
          </div>
          <Card
            title="Rincian Capaian per Pabrik & Model"
            help="Perbandingan total unit selesai dan rencana produksi dari seluruh order manufaktur operasional."
            provenance="SYNTHETIC"
            className="lg:col-span-5"
          >
            {(attainment.syntheticSummary.breakdown || []).length === 0 ? (
              <EmptyState title="Belum ada data capaian" description="Capaian akan terhitung otomatis dari order produksi aktif." />
            ) : (
              <div className="space-y-2 text-xs">
                {attainment.syntheticSummary.breakdown.map((b: any) => (
                  <div
                    key={`${b.factory_code}-${b.model_code}`}
                    className="flex items-center justify-between gap-2 p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg"
                  >
                    <div>
                      <span className="font-mono font-bold text-[#0F172A]">{b.model_code}</span>
                      <span className="ml-2 text-[11px] text-[#64748B] font-mono">{b.factory_code}</span>
                    </div>
                    <span className="font-mono tabular-nums text-[#475569]">
                      {formatNumber(b.total_completed_qty)} / {formatNumber(b.total_planned_qty)} ({b.attainmentPct ?? 0}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card
            title={hasOfficialSeries ? 'Referensi Produksi Global' : 'Seri Produksi Global'}
            help={refHelp}
            provenance={refProvenance}
            className="lg:col-span-3"
          >
            {refSeries.length === 0 ? (
              <p className="text-xs text-[#64748B]">Belum ada seri produksi global.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {refSeries.slice(-4).map((s: any) => (
                  <div
                    key={s.period_code}
                    className="flex items-center justify-between py-1 border-b border-[#EEF2F6] last:border-0"
                  >
                    <span className="font-mono text-[#64748B]">{s.period_code}</span>
                    <span className="font-mono font-semibold tabular-nums text-[#0F172A]">{formatNumber(s.value)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
        );
      })()}

      {planDetail && (
        <Card
          title={`Detail Rencana Produksi · ${planDetail.plan_number}`}
          subtitle={`${planDetail.factory_name} · Sumber ${planDetail.demand_plan_number} · Periode ${planDetail.period_code}`}
          provenance="SYNTHETIC"
          action={<StatusBadge status={planDetail.status} />}
        >
          <div className="space-y-2 text-xs">
            {(planDetail.lines || []).map((l: any, idx: number) => (
              <div
                key={l.line_id || idx}
                className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between"
              >
                <span className="font-mono font-bold text-[#0F172A]">
                  {l.model_code} · {l.model_name} ({l.month_code})
                </span>
                <span className="font-mono tabular-nums font-semibold text-[#1E4D8C]">
                  {formatNumber(l.planned_qty)} unit
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'plans') && (
        <Card title="Daftar Rencana Produksi" provenance="SYNTHETIC">
          {(ws.plans || []).length === 0 ? (
            <EmptyState title="Belum ada rencana produksi" description="Buat rencana produksi dari rencana permintaan yang telah dirilis." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Nomor Rencana</th>
                    <th className="py-2.5 px-3 font-semibold">Rencana Permintaan</th>
                    <th className="py-2.5 px-3 font-semibold">Pabrik & Kapasitas</th>
                    <th className="py-2.5 px-3 font-semibold">Jadwal Model</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {ws.plans.map((p: any) => (
                    <tr key={p.production_plan_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">
                        <Link to={`/app/production/plans/${p.production_plan_id}`} className="text-[#3270BC] hover:underline">
                          {p.plan_number}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 font-mono">{p.demand_plan_number}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-[#0F172A]">{p.factory_name}</div>
                        <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                          {p.scenario_code} (Kap: {formatNumber(p.capacity_units)})
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {(p.lines || []).map((l: any) => `${l.model_code}: ${formatNumber(l.planned_qty)}`).join(', ')}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={p.status} /></td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {hasPermission('production.write') && p.status === 'DRAFT' && (
                          <Button size="sm" variant="secondary" onClick={() => transitionPlan(p.production_plan_id, 'SUBMIT')}>
                            Ajukan
                          </Button>
                        )}
                        {hasPermission('production.approve') && p.status === 'UNDER_REVIEW' && (
                          <Button size="sm" variant="primary" onClick={() => transitionPlan(p.production_plan_id, 'APPROVE')}>
                            Setujui
                          </Button>
                        )}
                        {hasPermission('production.write') && ['APPROVED', 'DRAFT'].includes(p.status) && (
                          <Button size="sm" variant="secondary" onClick={() => transitionPlan(p.production_plan_id, 'RELEASE')}>
                            Rilis
                          </Button>
                        )}
                        {hasPermission('production.approve') && !['FROZEN', 'CANCELLED', 'COMPLETED'].includes(p.status) && (
                          <Button size="sm" variant="ghost" onClick={() => transitionPlan(p.production_plan_id, 'FREEZE')}>
                            <Lock className="w-3 h-3" /> Bekukan
                          </Button>
                        )}
                        {hasPermission('production.write') && !['CANCELLED', 'COMPLETED'].includes(p.status) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Ubah rencana produksi"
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
                            <Play className="w-3 h-3" /> Jalankan MRP
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Ketertelusuran"
                          onClick={() =>
                            setTraceTarget({
                              entityType: 'PRODUCTION_PLAN',
                              entityId: p.production_plan_id,
                              label: p.plan_number,
                            })
                          }
                        >
                          <GitBranch className="w-3 h-3" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {(section === 'overview' || section === 'mrp' || section === 'shortages') && mrpDetail && (
        <Card
          title={`Hasil Perhitungan MRP · ${mrpDetail.run_number}`}
          subtitle={`Rencana ${mrpDetail.production_plan_number} · Dijalankan ${mrpDetail.run_at?.slice(0, 16).replace('T', ' ')}`}
          help="Kebutuhan Bersih = maks(0, Kebutuhan Kotor + Safety Stock − Stok Tersedia − Pasokan Masuk Terkonfirmasi)."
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
          {mrpRows.length === 0 ? (
            <EmptyState
              title={section === 'shortages' ? 'Tidak ada kekurangan material' : 'Tidak ada baris kebutuhan MRP'}
              description="Seluruh kebutuhan komponen saat ini tercukupi oleh stok tersedia dan pasokan masuk."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Komponen</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Kebutuhan Kotor</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Tersedia</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Pasokan Masuk</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Safety Stock</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Kekurangan Bersih</th>
                    <th className="py-2.5 px-3 font-semibold">
                      <span className="inline-flex items-center gap-1">
                        Tgl Rilis Order
                        <InfoTooltip
                          title="Lead-Time Backward Scheduling"
                          content="Tanggal rilis pesanan yang direkomendasikan = Tanggal Dibutuhkan (Need-By Date) dikurangi lead time pemasok terkualifikasi."
                        />
                      </span>
                    </th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      <span className="inline-flex items-center gap-1 justify-end">
                        Saran EOQ
                        <InfoTooltip
                          title="Economic Order Quantity (EOQ)"
                          content="Lot pemesanan optimal Wilson: ceil(√(2·D·S / H)), dengan D = kebutuhan tahunan (12× net requirement), S = USD 250/PO, dan H = 20% × harga satuan komponen."
                        />
                      </span>
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Pengadaan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {mrpRows.map((r: any) => (
                    <tr key={r.requirement_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-bold text-[#0F172A]">{r.part_code}</div>
                        <div className="text-[11px] text-[#64748B]">{r.part_name}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(r.gross_requirement)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(r.available_stock)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(r.confirmed_inbound)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(r.safety_stock)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold">{formatNumber(r.net_requirement)}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                        <div className="text-[#0F172A]">{r.recommended_order_release_date || '-'}</div>
                        <div className="text-[10px] text-[#64748B]">
                          {r.lead_time_days != null ? `LT ${r.lead_time_days} hr · Need ${r.need_by_date}` : `Need ${r.need_by_date}`}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {r.eoq_suggested_qty != null ? formatNumber(r.eoq_suggested_qty) : '-'}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={r.status} /></td>
                      <td className="py-2.5 px-3 text-right">
                        {r.linked_pr_number ? (
                          <span className="font-mono text-[#15803D] font-semibold">{r.linked_pr_number}</span>
                        ) : r.status === 'SHORTAGE' && hasPermission('procurement.write', 'production.write') ? (
                          <Button size="sm" variant="amber" onClick={() => handleCreateShortagePr(r)}>
                            <ShoppingCart className="w-3 h-3" /> Buat PR
                          </Button>
                        ) : (
                          <span className="text-[#64748B]">-</span>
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

      {(section === 'overview' || section === 'bom' || section === 'factories' || section === 'capacity') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {(section === 'overview' || section === 'bom') && (
            <Card
              title="Struktur Bill of Material (BOM)"
              help="Hanya revisi BOM berstatus Draf yang dapat diubah langsung. Untuk mengubah BOM Aktif, buat revisi baru lalu aktifkan."
              provenance="SYNTHETIC"
            >
              <div className="space-y-3">
                {ws.boms.map((b: any) => (
                  <div key={b.bom_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0F172A]">
                        {b.model_code} · {b.revision}
                      </span>
                      <div className="flex items-center gap-2">
                        {hasPermission('production.write') && b.status === 'DRAFT' && (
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
                            <Edit3 className="w-3 h-3" /> Ubah Komponen
                          </Button>
                        )}
                        {hasPermission('production.approve', 'production.write') && b.status !== 'ACTIVE' && (
                          <Button size="sm" variant="secondary" onClick={() => handleActivateBom(b.bom_id)}>
                            Aktifkan
                          </Button>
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
            <Card title="Pabrik & Skenario Kapasitas" provenance="SYNTHETIC">
              <div className="space-y-3 text-xs">
                {(section === 'factories' || section === 'overview') && (
                  <div className="space-y-2">
                    <div className="font-semibold text-[#0F172A]">Pabrik Manufaktur</div>
                    {ws.factories.map((f: any) => (
                      <div
                        key={f.factory_id}
                        className="p-3 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-mono font-bold text-[#0F172A]">
                            {f.factory_code} · {f.factory_name}
                          </div>
                          <div className="text-[#64748B] mt-0.5">
                            {f.location_label} · {f.process_scope}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge status={f.status} />
                          {hasPermission('production.write') && (
                            <Button size="sm" variant="ghost" title="Ubah pabrik" onClick={() => setEditFactory({ ...f })}>
                              <Edit3 className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="font-semibold text-[#0F172A]">Skenario Kapasitas</div>
                  {ws.capacityScenarios.map((c: any) => (
                    <div
                      key={c.scenario_id}
                      className="p-3 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-mono font-bold text-[#0F172A]">{c.scenario_code}</div>
                        <div className="text-[#64748B] mt-0.5">
                          {c.factory_name} · {c.model_code} ({c.period_code})
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#1E4D8C] tabular-nums">
                          {formatNumber(c.capacity_units)} unit/bln
                        </span>
                        {hasPermission('production.write') && (
                          <Button size="sm" variant="ghost" title="Ubah kapasitas" onClick={() => setEditCap({ ...c })}>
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

      <Modal open={planModal} title="Buat Rencana Produksi" onClose={() => setPlanModal(false)}>
        <form onSubmit={handleCreatePlan} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Rencana Permintaan Sumber (Harus Dirilis)</label>
            <select
              required
              value={planForm.demandPlanId}
              onChange={(e) => setPlanForm({ ...planForm, demandPlanId: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              {demandPlans.map((d) => (
                <option key={d.demand_plan_id} value={d.demand_plan_id}>
                  {d.plan_number} · {d.plan_name} ({formatStatusLabel(d.status)})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Pabrik</label>
              <select
                required
                value={planForm.factoryId}
                onChange={(e) => setPlanForm({ ...planForm, factoryId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {ws.factories.map((f: any) => (
                  <option key={f.factory_id} value={f.factory_id}>
                    {f.factory_code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Skenario Kapasitas</label>
              <select
                required
                value={planForm.capacityScenarioId}
                onChange={(e) => setPlanForm({ ...planForm, capacityScenarioId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {ws.capacityScenarios.map((c: any) => (
                  <option key={c.scenario_id} value={c.scenario_id}>
                    {c.scenario_code} ({formatNumber(c.capacity_units)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Periode</label>
              <input
                type="text"
                required
                value={planForm.periodCode}
                onChange={(e) => setPlanForm({ ...planForm, periodCode: e.target.value })}
                placeholder="YYYY-MM"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Baris Jadwal Produksi</label>
              <Button
                size="sm"
                type="button"
                variant="secondary"
                onClick={() =>
                  setPlanForm({
                    ...planForm,
                    lines: [
                      ...planForm.lines,
                      { modelId: master?.models?.[0]?.model_id || '', monthCode: planForm.periodCode, plannedQty: 20 },
                    ],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Tambah Baris
              </Button>
            </div>
            {planForm.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  required
                  value={line.modelId}
                  onChange={(e) => {
                    const next = [...planForm.lines];
                    next[idx] = { ...next[idx], modelId: e.target.value };
                    setPlanForm({ ...planForm, lines: next });
                  }}
                  className="col-span-5 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {(master?.models || []).map((m: any) => (
                    <option key={m.model_id} value={m.model_id}>
                      {m.model_code} · {m.model_name}
                    </option>
                  ))}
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
                    aria-label="Hapus baris"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={!planForm.demandPlanId || !planForm.factoryId}>
            Simpan Rencana Produksi
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(editPlan)} title={`Ubah Rencana Produksi · ${editPlan?.plan_number || ''}`} onClose={() => setEditPlan(null)}>
        {editPlan && (
          <form onSubmit={handleEditPlan} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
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
              <div>
                <label className="block font-semibold mb-1">Skenario Kapasitas</label>
                <select
                  value={editPlan.capacity_scenario_id}
                  onChange={(e) => setEditPlan({ ...editPlan, capacity_scenario_id: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {ws.capacityScenarios.map((c: any) => (
                    <option key={c.scenario_id} value={c.scenario_id}>
                      {c.scenario_code} ({formatNumber(c.capacity_units)})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Baris Jadwal</label>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setEditPlan({
                      ...editPlan,
                      lines: [
                        ...editPlan.lines,
                        { modelId: master?.models?.[0]?.model_id || '', monthCode: editPlan.period_code, plannedQty: 15 },
                      ],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Tambah Baris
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
                    {(master?.models || []).map((m: any) => (
                      <option key={m.model_id} value={m.model_id}>
                        {m.model_code}
                      </option>
                    ))}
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
                      onClick={() =>
                        setEditPlan({ ...editPlan, lines: editPlan.lines.filter((_: any, i: number) => i !== idx) })
                      }
                      className="col-span-1 text-[#B91C1C] flex justify-center cursor-pointer"
                      aria-label="Hapus baris"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {(editPlan.is_frozen === 1 || editPlan.status === 'FROZEN') && (
              <div>
                <label className="block font-semibold mb-1">Alasan Buka Kunci (Wajib untuk Rencana Dibekukan)</label>
                <input
                  type="text"
                  required
                  value={editPlan.unfreezeReason}
                  onChange={(e) => setEditPlan({ ...editPlan, unfreezeReason: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
                />
              </div>
            )}
            <Button type="submit" variant="primary" className="w-full">Simpan Perubahan</Button>
          </form>
        )}
      </Modal>

      <Modal open={factoryModal} title="Tambah Pabrik Manufaktur" onClose={() => setFactoryModal(false)}>
        <form onSubmit={handleCreateFactory} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Kode Pabrik</label>
              <input
                type="text"
                required
                value={factoryForm.factoryCode}
                onChange={(e) => setFactoryForm({ ...factoryForm, factoryCode: e.target.value })}
                placeholder="FAC-ID-01"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Wilayah</label>
              <select
                required
                value={factoryForm.regionId}
                onChange={(e) => setFactoryForm({ ...factoryForm, regionId: e.target.value })}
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
            <label className="block font-semibold mb-1">Nama Pabrik</label>
            <input
              type="text"
              required
              value={factoryForm.factoryName}
              onChange={(e) => setFactoryForm({ ...factoryForm, factoryName: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Lokasi</label>
              <input
                type="text"
                required
                value={factoryForm.locationLabel}
                onChange={(e) => setFactoryForm({ ...factoryForm, locationLabel: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Lingkup Proses</label>
              <input
                type="text"
                required
                value={factoryForm.processScope}
                onChange={(e) => setFactoryForm({ ...factoryForm, processScope: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Simpan Pabrik</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editFactory)} title={`Ubah Pabrik · ${editFactory?.factory_code || ''}`} onClose={() => setEditFactory(null)}>
        {editFactory && (
          <form onSubmit={handleSaveFactoryEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Nama Pabrik</label>
                <input
                  type="text"
                  required
                  value={editFactory.factory_name}
                  onChange={(e) => setEditFactory({ ...editFactory, factory_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Status</label>
                <select
                  value={editFactory.status}
                  onChange={(e) => setEditFactory({ ...editFactory, status: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  <option value="ACTIVE">Aktif</option>
                  <option value="INACTIVE">Nonaktif</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Lokasi</label>
              <input
                type="text"
                required
                value={editFactory.location_label}
                onChange={(e) => setEditFactory({ ...editFactory, location_label: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Lingkup Proses</label>
              <input
                type="text"
                required
                value={editFactory.process_scope}
                onChange={(e) => setEditFactory({ ...editFactory, process_scope: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <Button type="submit" variant="primary" className="w-full">Simpan Perubahan</Button>
          </form>
        )}
      </Modal>

      <Modal open={capModal} title="Tambah Skenario Kapasitas" onClose={() => setCapModal(false)}>
        <form onSubmit={handleCreateCapacity} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Kode Skenario</label>
              <input
                type="text"
                required
                value={capForm.scenarioCode}
                onChange={(e) => setCapForm({ ...capForm, scenarioCode: e.target.value })}
                placeholder="CAP-Q4-01"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Pabrik</label>
              <select
                required
                value={capForm.factoryId}
                onChange={(e) => setCapForm({ ...capForm, factoryId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {ws.factories.map((f: any) => (
                  <option key={f.factory_id} value={f.factory_id}>
                    {f.factory_code}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Model</label>
              <select
                required
                value={capForm.modelId}
                onChange={(e) => setCapForm({ ...capForm, modelId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.models || []).map((m: any) => (
                  <option key={m.model_id} value={m.model_id}>
                    {m.model_code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Periode</label>
              <input
                type="text"
                required
                value={capForm.periodCode}
                onChange={(e) => setCapForm({ ...capForm, periodCode: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Unit/Bulan</label>
              <input
                type="number"
                min={1}
                required
                value={capForm.capacityUnits}
                onChange={(e) => setCapForm({ ...capForm, capacityUnits: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Simpan Skenario</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editCap)} title={`Ubah Kapasitas · ${editCap?.scenario_code || ''}`} onClose={() => setEditCap(null)}>
        {editCap && (
          <form onSubmit={handleSaveCapEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Kapasitas Bulanan (Unit)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={editCap.capacity_units}
                  onChange={(e) => setEditCap({ ...editCap, capacity_units: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Shift per Hari</label>
                <input
                  type="number"
                  min={1}
                  max={3}
                  required
                  value={editCap.shifts_per_day}
                  onChange={(e) => setEditCap({ ...editCap, shifts_per_day: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-[#475569]">
              <input
                type="checkbox"
                checked={editCap.is_active === 1 || editCap.is_active === true}
                onChange={(e) => setEditCap({ ...editCap, is_active: e.target.checked ? 1 : 0 })}
              />
              <span>Skenario aktif</span>
            </label>
            <Button type="submit" variant="primary" className="w-full">Simpan Perubahan</Button>
          </form>
        )}
      </Modal>

      <Modal open={bomModal} title="Buat Revisi BOM" onClose={() => setBomModal(false)}>
        <form onSubmit={handleCreateBom} className="space-y-3 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Model</label>
              <select
                required
                value={bomForm.modelId}
                onChange={(e) => setBomForm({ ...bomForm, modelId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.models || []).map((m: any) => (
                  <option key={m.model_id} value={m.model_id}>
                    {m.model_code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Revisi</label>
              <input
                type="text"
                required
                value={bomForm.revision}
                onChange={(e) => setBomForm({ ...bomForm, revision: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Berlaku Mulai</label>
              <input
                type="date"
                required
                value={bomForm.effectiveFrom}
                onChange={(e) => setBomForm({ ...bomForm, effectiveFrom: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Komponen Penyusun</label>
              <Button
                size="sm"
                type="button"
                variant="secondary"
                onClick={() =>
                  setBomForm({
                    ...bomForm,
                    items: [...bomForm.items, { partId: master?.parts?.[0]?.part_id || '', qtyPerUnit: 1 }],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Tambah Komponen
              </Button>
            </div>
            {bomForm.items.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  required
                  value={item.partId}
                  onChange={(e) => {
                    const next = [...bomForm.items];
                    next[idx] = { ...next[idx], partId: e.target.value };
                    setBomForm({ ...bomForm, items: next });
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
                    aria-label="Hapus komponen"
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
              checked={bomForm.activateImmediately}
              onChange={(e) => setBomForm({ ...bomForm, activateImmediately: e.target.checked })}
            />
            <span>Aktifkan segera (kosongkan untuk menyimpan sebagai Draf yang dapat diubah)</span>
          </label>
          <Button type="submit" variant="primary" className="w-full">Simpan Revisi BOM</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editBom)} title={`Ubah Komponen BOM · ${editBom?.label || ''}`} onClose={() => setEditBom(null)}>
        {editBom && (
          <form onSubmit={handleSaveBomItems} className="space-y-3 text-xs">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Daftar Komponen</label>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setEditBom({
                      ...editBom,
                      items: [...editBom.items, { partId: master?.parts?.[0]?.part_id || '', qtyPerUnit: 1 }],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Tambah Komponen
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
                      onClick={() =>
                        setEditBom({ ...editBom, items: editBom.items.filter((_: any, i: number) => i !== idx) })
                      }
                      className="col-span-1 text-[#B91C1C] flex justify-center cursor-pointer"
                      aria-label="Hapus komponen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Button type="submit" variant="primary" className="w-full">Simpan Komponen BOM</Button>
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
  const [progressForm, setProgressForm] = useState({ stage: 'FINAL_ASSEMBLY', producedQty: 1, note: '' });
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    label: string;
    variant: 'primary' | 'danger' | 'amber';
    onConfirm: () => void;
  } | null>(null);
  const [traceTarget, setTraceTarget] = useState<{ entityType: string; entityId: string; label?: string } | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [newOrder, setNewOrder] = useState({ productionPlanId: '', modelId: '', mrpRunId: '', plannedQty: 15 });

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

  const defaultRawWarehouseId = useMemo(() => {
    const whs = master?.warehouses || [];
    return (
      whs.find((w: any) => w.warehouse_type === 'RAW_MATERIAL')?.warehouse_id ||
      whs.find((w: any) => w.warehouse_type === 'MIXED')?.warehouse_id ||
      whs[0]?.warehouse_id ||
      ''
    );
  }, [master]);

  const defaultFgWarehouseId = useMemo(() => {
    const whs = master?.warehouses || [];
    return (
      whs.find((w: any) => w.warehouse_type === 'FINISHED_GOODS')?.warehouse_id ||
      whs.find((w: any) => w.warehouse_type === 'MIXED')?.warehouse_id ||
      whs[0]?.warehouse_id ||
      ''
    );
  }, [master]);

  useEffect(() => {
    const firstPlan = ws?.plans?.[0]?.production_plan_id || '';
    const firstMrp = ws?.mrpRuns?.[0]?.mrp_run_id || '';
    const firstModel = master?.models?.[0]?.model_id || '';
    setNewOrder((prev) => {
      const planValid = (ws?.plans || []).some((p: any) => p.production_plan_id === prev.productionPlanId);
      const mrpValid = (ws?.mrpRuns || []).some((m: any) => m.mrp_run_id === prev.mrpRunId);
      const modelValid = (master?.models || []).some((m: any) => m.model_id === prev.modelId);
      if (planValid && mrpValid && modelValid) return prev;
      return {
        ...prev,
        productionPlanId: planValid ? prev.productionPlanId : firstPlan || prev.productionPlanId,
        mrpRunId: mrpValid ? prev.mrpRunId : firstMrp || prev.mrpRunId,
        modelId: modelValid ? prev.modelId : firstModel || prev.modelId,
      };
    });
  }, [ws, master]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/production/orders', {
        method: 'POST',
        body: { ...newOrder, plannedQty: Number(newOrder.plannedQty) },
      });
      setOrderModal(false);
      setMsg({ tone: 'success', text: 'Order produksi berhasil dibuat.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat order produksi.' });
    }
  };

  const runAction = async (orderId: string, action: string, extra?: Record<string, unknown>) => {
    setMsg(null);
    try {
      await apiFetch(`/production/orders/${orderId}/action`, { method: 'POST', body: { action, ...extra } });
      setMsg({ tone: 'success', text: `Order produksi diperbarui (${formatDomainToken(action)}).` });
      setOverrideModal(null);
      setOverrideReason('');
      setProgressOrder(null);
      load();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MRP_SHORTAGE_OVERRIDE_REQUIRED') {
        setOverrideModal(orderId);
      } else {
        setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Aksi order produksi gagal.' });
      }
    }
  };

  if (!ws) return <LoadingState />;

  const detailProgressPct =
    orderDetail && Number(orderDetail.planned_qty) > 0
      ? Math.min(100, Math.round((Number(orderDetail.completed_qty || 0) / Number(orderDetail.planned_qty)) * 100))
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Order Produksi & Antrean Kendaraan Jadi"
        help="Pengeluaran komponen (Issue Material) menerapkan BOM aktif × (1 + scrap factor). Unit selesai produksi masuk antrean check-in gudang (FG GRN) sebelum menjadi stok tersedia."
        actions={
          hasPermission('production.write') && (
            <Button variant="primary" onClick={() => setOrderModal(true)}>
              <Plus className="w-4 h-4" /> Buat Order Produksi
            </Button>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {orderDetail && (
        <Card
          title={`Detail Order · ${orderDetail.order_number}`}
          subtitle={`${orderDetail.model_code} · ${orderDetail.model_name} · ${orderDetail.factory_name}`}
          provenance="SYNTHETIC"
          action={<StatusBadge status={orderDetail.status} />}
        >
          <div className="mb-4">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-[#0F172A]">Progres Perakitan</span>
              <span className="font-mono tabular-nums text-[#1E4D8C] font-semibold">
                {formatNumber(orderDetail.completed_qty)} / {formatNumber(orderDetail.planned_qty)} unit ({detailProgressPct}%)
              </span>
            </div>
            <div className="h-2 bg-[#E2E8F0] rounded-full overflow-hidden">
              <div className="h-full bg-[#3270BC] rounded-full transition-all" style={{ width: `${detailProgressPct}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1">
              <div className="font-semibold text-[#0F172A]">Keterkaitan Dokumen</div>
              <div>
                Rencana Produksi:{' '}
                <span className="font-mono">{orderDetail.production_plan_number || orderDetail.production_plan_id}</span>
              </div>
              <div>
                Referensi MRP:{' '}
                <span className="font-mono">{orderDetail.mrp_run_number || orderDetail.mrp_run_id}</span>
              </div>
              <div>
                Material Diterbitkan:{' '}
                <span className="font-mono">
                  {orderDetail.materials_issued_at
                    ? `Ya · ${String(orderDetail.materials_issued_at).slice(0, 16).replace('T', ' ')}`
                    : 'Belum diterbitkan'}
                </span>
              </div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1">
              <div className="font-semibold text-[#0F172A]">
                Log Lantai Produksi ({(orderDetail.progressEvents || []).length})
              </div>
              {(orderDetail.progressEvents || []).length === 0 ? (
                <p className="text-[#64748B]">Belum ada aktivitas perakitan tercatat.</p>
              ) : (
                orderDetail.progressEvents.slice(-5).map((ev: any, idx: number) => (
                  <div key={ev.event_id || idx} className="font-mono text-[11px] text-[#334155]">
                    {formatDomainToken(ev.stage)} · +{formatNumber(ev.produced_qty)} unit ·{' '}
                    {ev.occurred_at?.slice(0, 16).replace('T', ' ')}
                    {ev.note ? ` · ${ev.note}` : ''}
                  </div>
                ))
              )}
            </div>
          </div>
        </Card>
      )}

      <Card title="Daftar Order Produksi" provenance="SYNTHETIC">
        {(ws.orders || []).length === 0 ? (
          <EmptyState title="Belum ada order produksi" description="Buat order produksi dari rencana produksi dan hasil MRP aktif." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Nomor Order</th>
                  <th className="py-2.5 px-3 font-semibold">Model & Pabrik</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Selesai / Target</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Aksi Lantai Produksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {ws.orders.map((o: any) => (
                  <tr key={o.production_order_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">
                      <Link to={`/app/production/orders/${o.production_order_id}`} className="text-[#3270BC] hover:underline">
                        {o.order_number}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#0F172A]">
                        {o.model_code} · {o.model_name}
                      </div>
                      <div className="text-[11px] text-[#64748B]">{o.factory_name}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatNumber(o.completed_qty)} / {formatNumber(o.planned_qty)}
                    </td>
                    <td className="py-2.5 px-3"><StatusBadge status={o.status} /></td>
                    <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                      {hasPermission('production.write') && o.status === 'PLANNED' && (
                        <Button size="sm" variant="secondary" onClick={() => runAction(o.production_order_id, 'RELEASE')}>
                          <Factory className="w-3 h-3" /> Rilis
                        </Button>
                      )}
                      {hasPermission('production.write') && ['RELEASED', 'IN_PROGRESS'].includes(o.status) && !o.materials_issued_at && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() =>
                            runAction(o.production_order_id, 'ISSUE_MATERIALS', {
                              warehouseId: defaultRawWarehouseId || undefined,
                            })
                          }
                        >
                          Terbitkan Material
                        </Button>
                      )}
                      {hasPermission('production.write') && o.status === 'RELEASED' && (
                        <Button size="sm" variant="secondary" onClick={() => runAction(o.production_order_id, 'START')}>
                          <Play className="w-3 h-3" /> Mulai
                        </Button>
                      )}
                      {hasPermission('production.write') && ['RELEASED', 'IN_PROGRESS'].includes(o.status) && (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setProgressOrder(o);
                              setProgressForm({
                                stage: 'FINAL_ASSEMBLY',
                                producedQty: Math.max(1, Number(o.planned_qty) - Number(o.completed_qty)),
                                note: '',
                              });
                            }}
                          >
                            <TrendingUp className="w-3 h-3" /> Progres
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => runAction(o.production_order_id, 'HOLD', { note: 'Penahanan inspeksi lini' })}
                          >
                            <PauseCircle className="w-3 h-3" /> Tahan
                          </Button>
                          <Button
                            size="sm"
                            variant="amber"
                            onClick={() =>
                              setConfirmAction({
                                title: `Selesaikan Order ${o.order_number}`,
                                message: 'Menyelesaikan order ini akan menyiapkan unit kendaraan jadi untuk check-in (GRN) di gudang.',
                                label: 'Selesaikan Order',
                                variant: 'amber',
                                onConfirm: () =>
                                  runAction(o.production_order_id, 'COMPLETE', {
                                    targetFgWarehouseId: defaultFgWarehouseId || undefined,
                                  }),
                              })
                            }
                          >
                            <CheckCircle2 className="w-3 h-3" /> Selesaikan
                          </Button>
                        </>
                      )}
                      {hasPermission('production.write') && o.status === 'ON_HOLD' && (
                        <Button size="sm" variant="secondary" onClick={() => runAction(o.production_order_id, 'RESUME')}>
                          Lanjutkan
                        </Button>
                      )}
                      {hasPermission('production.write') &&
                        !o.materials_issued_at &&
                        ['PLANNED', 'RELEASED', 'ON_HOLD'].includes(o.status) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setConfirmAction({
                                title: `Batalkan Order ${o.order_number}`,
                                message: 'Batalkan order produksi manufaktur ini?',
                                label: 'Batalkan Order',
                                variant: 'danger',
                                onConfirm: () =>
                                  runAction(o.production_order_id, 'CANCEL', { note: 'Dibatalkan oleh perencana produksi' }),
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
                        onClick={() =>
                          setTraceTarget({
                            entityType: 'PRODUCTION_ORDER',
                            entityId: o.production_order_id,
                            label: o.order_number,
                          })
                        }
                      >
                        <GitBranch className="w-3 h-3" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Antrean Check-In Kendaraan Jadi (FG GRN)"
        help="Unit kendaraan yang selesai dirakit menunggu penerimaan fisik (GRN) oleh tim gudang sebelum masuk ke saldo stok tersedia."
        provenance="SYNTHETIC"
      >
        {(ws.fgReceiptReferences || []).length === 0 ? (
          <EmptyState title="Tidak ada antrean check-in" description="Referensi kendaraan jadi akan muncul setelah order produksi diselesaikan." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Referensi</th>
                  <th className="py-2.5 px-3 font-semibold">Order Produksi</th>
                  <th className="py-2.5 px-3 font-semibold">Model & Gudang</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Check-In / Selesai</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Gudang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {ws.fgReceiptReferences.map((fg: any) => (
                  <tr key={fg.fg_receipt_ref_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{fg.reference_number}</td>
                    <td className="py-2.5 px-3 font-mono">{fg.production_order_number}</td>
                    <td className="py-2.5 px-3">
                      {fg.model_code} → {fg.warehouse_code}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatNumber(fg.received_qty)} / {formatNumber(fg.completed_qty)}
                    </td>
                    <td className="py-2.5 px-3"><StatusBadge status={fg.status} /></td>
                    <td className="py-2.5 px-3 text-right">
                      <Link to="/app/inventory/goods-receipts" className="text-[#3270BC] font-semibold hover:underline">
                        Terima di Gudang
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={orderModal} title="Buat Order Produksi" onClose={() => setOrderModal(false)}>
        <form onSubmit={handleCreateOrder} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Rencana Produksi</label>
            <select
              required
              value={newOrder.productionPlanId}
              onChange={(e) => setNewOrder({ ...newOrder, productionPlanId: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              {ws.plans.map((p: any) => (
                <option key={p.production_plan_id} value={p.production_plan_id}>
                  {p.plan_number} · {p.factory_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Referensi MRP</label>
            <select
              required
              value={newOrder.mrpRunId}
              onChange={(e) => setNewOrder({ ...newOrder, mrpRunId: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              {ws.mrpRuns.map((m: any) => (
                <option key={m.mrp_run_id} value={m.mrp_run_id}>
                  {m.run_number} ({m.production_plan_number})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Model Kendaraan</label>
              <select
                required
                value={newOrder.modelId}
                onChange={(e) => setNewOrder({ ...newOrder, modelId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.models || []).map((m: any) => (
                  <option key={m.model_id} value={m.model_id}>
                    {m.model_code} · {m.model_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Target Jumlah</label>
              <input
                type="number"
                min={1}
                required
                value={newOrder.plannedQty}
                onChange={(e) => setNewOrder({ ...newOrder, plannedQty: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={!newOrder.productionPlanId || !newOrder.mrpRunId}>
            Simpan Order Produksi
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(progressOrder)} title={`Catat Progres Perakitan · ${progressOrder?.order_number || ''}`} onClose={() => setProgressOrder(null)}>
        {progressOrder && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runAction(progressOrder.production_order_id, 'PROGRESS', {
                producedQty: Number(progressForm.producedQty),
                stage: progressForm.stage,
                note: progressForm.note.trim() || undefined,
              });
            }}
            className="space-y-3 text-xs"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Tahapan</label>
                <select
                  value={progressForm.stage}
                  onChange={(e) => setProgressForm({ ...progressForm, stage: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {PROGRESS_STAGES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Tambahan Unit (Sisa: {formatNumber(Math.max(0, Number(progressOrder.planned_qty) - Number(progressOrder.completed_qty)))})
                </label>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, Number(progressOrder.planned_qty) - Number(progressOrder.completed_qty))}
                  required
                  value={progressForm.producedQty}
                  onChange={(e) => setProgressForm({ ...progressForm, producedQty: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Catatan Lini (Opsional)</label>
              <input
                type="text"
                value={progressForm.note}
                onChange={(e) => setProgressForm({ ...progressForm, note: e.target.value })}
                placeholder="Catatan shift atau pemeriksaan kualitas"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <Button type="submit" variant="primary" className="w-full">Simpan Progres</Button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(overrideModal)} title="Otorisasi Override Kekurangan Material" onClose={() => setOverrideModal(null)}>
        <div className="space-y-3 text-xs">
          <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg text-[#92400E] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Hasil MRP terkait masih memiliki kekurangan komponen. Isi alasan otorisasi untuk tetap merilis order ini.</span>
          </div>
          <textarea
            rows={3}
            required
            placeholder="Alasan override (mis. Pengiriman komponen dipercepat tiba sebelum perakitan)"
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
            Otorisasi & Rilis Order
          </Button>
        </div>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || 'Konfirmasi'}
        message={confirmAction?.message || ''}
        confirmLabel={confirmAction?.label || 'Konfirmasi'}
        variant={confirmAction?.variant || 'amber'}
        onConfirm={() => confirmAction?.onConfirm()}
        onClose={() => setConfirmAction(null)}
      />

      <TraceabilityModal target={traceTarget} onClose={() => setTraceTarget(null)} />
    </div>
  );
}
