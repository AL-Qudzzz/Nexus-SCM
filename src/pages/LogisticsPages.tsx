import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Edit3, GitBranch, MapPin, Plus, Route, Send, ShieldCheck, Truck, XCircle } from 'lucide-react';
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
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { AttachmentsPanel, ConfirmModal, TraceabilityModal } from '../components/ui/EntityExtensions.tsx';

function toLocalDateTimeInput(daysFromNow: number, hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hour, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localDateTimeToIso(value: string): string {
  if (!value) return new Date().toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

function formatCo2eDisplay(co2eKg: number | null | undefined): string {
  if (co2eKg === null || co2eKg === undefined || !Number.isFinite(Number(co2eKg))) {
    return 'Belum dihitung';
  }
  return `${formatNumber(co2eKg)} kg CO2e (Simulasi)`;
}

export function LogisticsShipmentsPage({
  detailShipmentId,
  subTab = 'overview',
  initialSection = 'overview',
}: {
  detailShipmentId?: string;
  subTab?: 'overview' | 'tracking' | 'pod';
  initialSection?: 'overview' | 'allocations' | 'shipments' | 'routes';
}) {
  const { hasPermission } = useAuth();
  const [section, setSection] = useState<'overview' | 'allocations' | 'shipments' | 'routes'>(initialSection);
  const [allocations, setAllocations] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [dealerOrders, setDealerOrders] = useState<any[]>([]);
  const [master, setMaster] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);

  const [allocModal, setAllocModal] = useState(false);
  const [shpModal, setShpModal] = useState(false);
  const [routeModal, setRouteModal] = useState(false);
  const [editRoute, setEditRoute] = useState<any>(null);
  const [rejectAllocTarget, setRejectAllocTarget] = useState<any>(null);
  const [rejectAllocReason, setRejectAllocReason] = useState('');
  const [resolveNote, setResolveNote] = useState('');
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    variant?: 'primary' | 'danger' | 'amber';
    onConfirm: () => void;
  } | null>(null);
  const [traceTarget, setTraceTarget] = useState<{ entityType: string; entityId: string; label?: string } | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const [allocForm, setAllocForm] = useState({
    dealerOrderId: '',
    warehouseId: '',
    modelId: '',
    allocatedQty: 1,
    requireApproval: false,
  });
  const [shpForm, setShpForm] = useState({
    allocationId: '',
    carrierId: '',
    routeScenarioId: '',
    plannedDispatchAt: toLocalDateTimeInput(1, 8),
    promisedDeliveryAt: toLocalDateTimeInput(3, 16),
  });
  const [routeForm, setRouteForm] = useState({
    scenarioCode: '',
    originWarehouseId: '',
    destinationLabel: '',
    transportMode: 'ROAD',
    distanceKm: 320,
    estimatedHours: 6,
    emissionFactorKgPerTkm: 0.095,
    notes: '',
  });
  const [trackForm, setTrackForm] = useState({
    eventType: 'IN_TRANSIT',
    locationLabel: '',
    note: '',
  });
  const [podForm, setPodForm] = useState({
    receiverName: '',
    receiverRole: 'Kepala Penerimaan Dealer',
    acceptedQty: 0,
    rejectedQty: 0,
    discrepancyNote: '',
  });

  const load = () => {
    apiFetch<any[]>('/logistics/allocations').then(setAllocations).catch(() => {});
    apiFetch<any[]>('/logistics/shipments').then(setShipments).catch(() => {});
    apiFetch<any[]>('/logistics/route-scenarios').then(setRoutes).catch(() => {});
    apiFetch<any[]>('/demand/dealer-orders')
      .then((res) => setDealerOrders(Array.isArray(res) ? res : (res as any)?.items || []))
      .catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
    if (detailShipmentId) {
      apiFetch<any>(`/logistics/shipments/${detailShipmentId}`)
        .then((s) => {
          setDetail(s);
          const outstanding = Math.max(0, (s.dispatched_qty || 0) - ((s.delivered_qty || 0) + (s.rejected_qty || 0)));
          setPodForm((p) => ({ ...p, acceptedQty: outstanding }));
        })
        .catch(() => {});
    } else {
      setDetail(null);
    }
  };

  useEffect(() => {
    load();
  }, [detailShipmentId]);

  const allocatableOrders = useMemo(
    () =>
      dealerOrders.filter((o) => {
        if (!['APPROVED', 'PLANNED', 'PARTIALLY_ALLOCATED'].includes(o.status)) return false;
        const lines = o.lines || [];
        if (lines.length === 0) return true;
        return lines.some((l: any) => Number(l.quantity) > Number(l.fulfilled_qty || 0));
      }),
    [dealerOrders]
  );

  const fgWarehouses = useMemo(() => {
    const all = master?.warehouses || [];
    const preferred = all.filter((w: any) => ['FINISHED_GOODS', 'MIXED'].includes(w.warehouse_type));
    return preferred.length > 0 ? preferred : all;
  }, [master]);

  const activeRoutes = useMemo(() => routes.filter((r) => r.is_active !== 0), [routes]);
  const shippableAllocations = useMemo(
    () => allocations.filter((a) => ['RESERVED', 'APPROVED'].includes(a.status)),
    [allocations]
  );

  // Sync dynamic defaults once master/orders/routes load
  useEffect(() => {
    const firstOrder = allocatableOrders[0];
    const firstFgWh = fgWarehouses[0]?.warehouse_id || '';
    const firstModel = master?.models?.[0]?.model_id || '';
    setAllocForm((prev) => {
      const order = allocatableOrders.find((o) => o.dealer_order_id === prev.dealerOrderId) || firstOrder;
      const orderLines = order?.lines || [];
      const firstOpenLine =
        orderLines.find((l: any) => Number(l.quantity) > Number(l.fulfilled_qty || 0)) || orderLines[0];
      const nextDealerOrderId = order?.dealer_order_id || prev.dealerOrderId;
      const modelValid =
        orderLines.length > 0
          ? orderLines.some((l: any) => l.model_id === prev.modelId)
          : (master?.models || []).some((m: any) => m.model_id === prev.modelId);
      const nextModelId = modelValid ? prev.modelId : firstOpenLine?.model_id || firstModel;
      const nextWhId = fgWarehouses.some((w: any) => w.warehouse_id === prev.warehouseId) ? prev.warehouseId : firstFgWh;
      if (
        nextDealerOrderId === prev.dealerOrderId &&
        nextModelId === prev.modelId &&
        nextWhId === prev.warehouseId
      ) {
        return prev;
      }
      const remQty = firstOpenLine
        ? Math.max(1, Number(firstOpenLine.quantity) - Number(firstOpenLine.fulfilled_qty || 0))
        : prev.allocatedQty;
      return {
        ...prev,
        dealerOrderId: nextDealerOrderId,
        warehouseId: nextWhId,
        modelId: nextModelId,
        allocatedQty: prev.dealerOrderId ? prev.allocatedQty : remQty,
      };
    });
  }, [allocatableOrders, fgWarehouses, master]);

  useEffect(() => {
    const firstCarrier = master?.carriers?.[0]?.carrier_id || '';
    const firstRoute = activeRoutes[0]?.route_scenario_id || '';
    const firstWh = fgWarehouses[0]?.warehouse_id || master?.warehouses?.[0]?.warehouse_id || '';
    setShpForm((prev) => ({
      ...prev,
      carrierId: (master?.carriers || []).some((c: any) => c.carrier_id === prev.carrierId) ? prev.carrierId : firstCarrier,
      routeScenarioId: activeRoutes.some((r) => r.route_scenario_id === prev.routeScenarioId)
        ? prev.routeScenarioId
        : firstRoute,
    }));
    setRouteForm((prev) => ({
      ...prev,
      originWarehouseId: (master?.warehouses || []).some((w: any) => w.warehouse_id === prev.originWarehouseId)
        ? prev.originWarehouseId
        : firstWh,
    }));
  }, [master, activeRoutes, fgWarehouses]);

  const selectedAllocOrder = useMemo(
    () => allocatableOrders.find((o) => o.dealer_order_id === allocForm.dealerOrderId) || null,
    [allocatableOrders, allocForm.dealerOrderId]
  );

  const handleSelectAllocOrder = (dealerOrderId: string) => {
    const order = allocatableOrders.find((o) => o.dealer_order_id === dealerOrderId);
    const lines = order?.lines || [];
    const firstOpenLine = lines.find((l: any) => Number(l.quantity) > Number(l.fulfilled_qty || 0)) || lines[0];
    setAllocForm((prev) => ({
      ...prev,
      dealerOrderId,
      modelId: firstOpenLine?.model_id || master?.models?.[0]?.model_id || prev.modelId,
      allocatedQty: firstOpenLine
        ? Math.max(1, Number(firstOpenLine.quantity) - Number(firstOpenLine.fulfilled_qty || 0))
        : prev.allocatedQty,
    }));
  };

  const handleCreateAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/logistics/allocations', {
        method: 'POST',
        body: {
          ...allocForm,
          allocatedQty: Number(allocForm.allocatedQty),
        },
      });
      setAllocModal(false);
      setMsg({
        tone: 'success',
        text: allocForm.requireApproval
          ? 'Alokasi kendaraan diajukan untuk persetujuan logistik.'
          : 'Alokasi kendaraan berhasil direservasi dari stok kendaraan jadi.',
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat alokasi kendaraan.' });
    }
  };

  const transitionAllocation = async (allocationId: string, action: string, comment?: string) => {
    setMsg(null);
    try {
      await apiFetch(`/logistics/allocations/${allocationId}/transition`, {
        method: 'POST',
        body: { action, comment },
      });
      setMsg({ tone: 'success', text: `Status alokasi diperbarui (${formatDomainToken(action)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengubah status alokasi.' });
    }
  };

  const handleConfirmRejectAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectAllocTarget) return;
    await transitionAllocation(rejectAllocTarget.allocation_id, 'REJECT', rejectAllocReason.trim());
    setRejectAllocTarget(null);
    setRejectAllocReason('');
  };

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/logistics/route-scenarios', {
        method: 'POST',
        body: {
          ...routeForm,
          distanceKm: Number(routeForm.distanceKm),
          estimatedHours: Number(routeForm.estimatedHours),
          emissionFactorKgPerTkm:
            routeForm.emissionFactorKgPerTkm === ('' as any) ? null : Number(routeForm.emissionFactorKgPerTkm),
        },
      });
      setRouteModal(false);
      setRouteForm((prev) => ({ ...prev, scenarioCode: '', destinationLabel: '', notes: '' }));
      setMsg({ tone: 'success', text: 'Skenario rute berhasil ditambahkan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat skenario rute.' });
    }
  };

  const handleSaveRouteEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRoute) return;
    setMsg(null);
    try {
      await apiFetch(`/logistics/route-scenarios/${editRoute.route_scenario_id}`, {
        method: 'PATCH',
        body: {
          destinationLabel: editRoute.destination_label,
          transportMode: editRoute.transport_mode,
          distanceKm: Number(editRoute.distance_km),
          estimatedHours: Number(editRoute.estimated_hours),
          emissionFactorKgPerTkm:
            editRoute.emission_factor_kg_per_tkm === '' || editRoute.emission_factor_kg_per_tkm === null
              ? null
              : Number(editRoute.emission_factor_kg_per_tkm),
          isActive: editRoute.is_active === 1 || editRoute.is_active === true,
          notes: editRoute.notes ?? '',
        },
      });
      setEditRoute(null);
      setMsg({ tone: 'success', text: 'Skenario rute berhasil diperbarui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui skenario rute.' });
    }
  };

  const handleCreateShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/logistics/shipments', {
        method: 'POST',
        body: {
          allocationId: shpForm.allocationId,
          carrierId: shpForm.carrierId,
          routeScenarioId: shpForm.routeScenarioId,
          plannedDispatchAt: localDateTimeToIso(shpForm.plannedDispatchAt),
          promisedDeliveryAt: localDateTimeToIso(shpForm.promisedDeliveryAt),
        },
      });
      setShpModal(false);
      setShpForm((prev) => ({
        ...prev,
        allocationId: '',
        plannedDispatchAt: toLocalDateTimeInput(1, 8),
        promisedDeliveryAt: toLocalDateTimeInput(3, 16),
      }));
      setMsg({ tone: 'success', text: 'Pengiriman direncanakan dan siap diberangkatkan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat pengiriman.' });
    }
  };

  const handleDispatch = async (id: string) => {
    setMsg(null);
    try {
      const updated = await apiFetch<any>(`/logistics/shipments/${id}/dispatch`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-dispatch-${id}-${Date.now()}` },
      });
      setDetail(updated);
      setMsg({ tone: 'success', text: `Pengiriman ${updated.shipment_number} diberangkatkan dan reservasi stok dikonsumsi.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memberangkatkan pengiriman.' });
    }
  };

  const handleCancelShipment = async (id: string) => {
    setMsg(null);
    try {
      const updated = await apiFetch<any>(`/logistics/shipments/${id}/cancel`, {
        method: 'POST',
        body: { reason: 'Dibatalkan oleh koordinator logistik' },
      });
      if (detail?.shipment_id === id) setDetail(updated);
      setMsg({ tone: 'success', text: `Pengiriman ${updated.shipment_number} dibatalkan.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membatalkan pengiriman.' });
    }
  };

  const handleResolveException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setMsg(null);
    try {
      const updated = await apiFetch<any>(`/logistics/shipments/${detail.shipment_id}/resolve-exception`, {
        method: 'POST',
        body: { resolutionNote: resolveNote, locationLabel: 'Hub Ekspedisi Regional' },
      });
      setDetail(updated);
      setResolveNote('');
      setMsg({ tone: 'success', text: `Pengecualian ${updated.shipment_number} ditangani; pengiriman kembali berjalan.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menyelesaikan pengecualian.' });
    }
  };

  const handleAddTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setMsg(null);
    try {
      const updated = await apiFetch(`/logistics/shipments/${detail.shipment_id}/tracking`, {
        method: 'POST',
        body: {
          eventType: trackForm.eventType,
          locationLabel: trackForm.locationLabel.trim(),
          note: trackForm.note.trim(),
        },
      });
      setDetail(updated);
      setTrackForm((prev) => ({ ...prev, locationLabel: '', note: '' }));
      setMsg({ tone: 'success', text: `Status pelacakan (${formatStatusLabel(trackForm.eventType)}) tercatat.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mencatat pelacakan.' });
    }
  };

  const handleRecordPod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setMsg(null);
    try {
      const updated = await apiFetch<any>(`/logistics/shipments/${detail.shipment_id}/pod`, {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-pod-${detail.shipment_id}-${Date.now()}` },
        body: {
          ...podForm,
          acceptedQty: Number(podForm.acceptedQty),
          rejectedQty: Number(podForm.rejectedQty),
        },
      });
      setDetail(updated);
      setPodForm((prev) => ({ ...prev, discrepancyNote: '' }));
      setMsg({ tone: 'success', text: `Bukti pengiriman (POD) tercatat (${formatStatusLabel(updated.status)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mencatat bukti pengiriman (POD).' });
    }
  };

  if (!master) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengiriman, Alokasi & Bukti Pengiriman"
        help="Alokasi mereservasi stok kendaraan jadi; keberangkatan memotong saldo gudang asal; pencatatan POD memperbarui pemenuhan pesanan dan stok dealer. Estimasi CO2e dihitung dari jarak rute, jumlah unit × massa kendaraan acuan, dan faktor emisi."
        actions={
          hasPermission('logistics.write') && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="secondary" onClick={() => setRouteModal(true)}>
                <Route className="w-4 h-4" /> Tambah Rute
              </Button>
              <Button variant="secondary" onClick={() => setAllocModal(true)}>
                <Plus className="w-4 h-4" /> Reservasi Alokasi
              </Button>
              <Button variant="primary" onClick={() => setShpModal(true)}>
                <Truck className="w-4 h-4" /> Buat Pengiriman
              </Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'overview', label: 'Semua Pemenuhan' },
          { key: 'shipments', label: 'Pengiriman' },
          { key: 'allocations', label: 'Alokasi Kendaraan' },
          { key: 'routes', label: 'Skenario Rute' },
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

      {detail && (
        <Card
          title={`Kendali Pengiriman · ${detail.shipment_number}`}
          subtitle={`${detail.model_code} (${formatNumber(detail.planned_qty)} unit) · ${detail.warehouse_code} → ${detail.dealer_name} · CO2e: ${formatCo2eDisplay(detail.co2e_kg)}`}
          action={
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setTraceTarget({ entityType: 'SHIPMENT', entityId: detail.shipment_id, label: detail.shipment_number })
                }
              >
                <GitBranch className="w-3.5 h-3.5" /> Ketertelusuran
              </Button>
              <StatusBadge status={detail.status} />
            </div>
          }
        >
          <div className="flex flex-wrap items-center gap-2 mb-4 pb-3 border-b border-[#EEF2F6] text-xs">
            <Link
              to={`/app/logistics/shipments/${detail.shipment_id}`}
              className={`px-2.5 py-1 rounded-md font-semibold ${
                subTab === 'overview' ? 'bg-[#1E4D8C] text-white' : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'
              }`}
            >
              Ringkasan & Lampiran
            </Link>
            <Link
              to={`/app/logistics/shipments/${detail.shipment_id}/tracking`}
              className={`px-2.5 py-1 rounded-md font-semibold ${
                subTab === 'tracking' ? 'bg-[#1E4D8C] text-white' : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'
              }`}
            >
              Linimasa Pelacakan
            </Link>
            <Link
              to={`/app/logistics/shipments/${detail.shipment_id}/pod`}
              className={`px-2.5 py-1 rounded-md font-semibold ${
                subTab === 'pod' ? 'bg-[#1E4D8C] text-white' : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'
              }`}
            >
              Bukti Pengiriman (POD)
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className={`space-y-3 ${subTab === 'pod' ? 'lg:order-2 opacity-90' : ''}`}>
              <div className="font-semibold text-[#0F172A]">Linimasa Perjalanan</div>
              <div className="space-y-1.5">
                {(detail.trackingEvents || []).length === 0 ? (
                  <p className="text-[#64748B]">Menunggu keberangkatan armada.</p>
                ) : (
                  detail.trackingEvents.map((ev: any) => (
                    <div key={ev.tracking_event_id} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-3">
                      <div>
                        <span className="font-semibold text-[#1E4D8C]">{formatStatusLabel(ev.event_type)}</span>
                        <span className="ml-2 text-[#0F172A]">{ev.location_label}</span>
                        {ev.note && <div className="text-[11px] text-[#64748B] mt-0.5">{ev.note}</div>}
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-[#64748B] shrink-0">
                        {ev.event_timestamp?.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {hasPermission('logistics.write') && detail.status === 'EXCEPTION' && (
                <form onSubmit={handleResolveException} className="p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl space-y-2">
                  <div className="font-semibold text-[#92400E] flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" /> Selesaikan Pengecualian Pengiriman
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Ringkasan penanganan (status kembali ke Dalam Perjalanan)"
                    value={resolveNote}
                    onChange={(e) => setResolveNote(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  />
                  <Button type="submit" size="sm" variant="amber">Selesaikan & Lanjutkan</Button>
                </form>
              )}

              {hasPermission('logistics.write') && ['DISPATCHED', 'IN_TRANSIT', 'EXCEPTION'].includes(detail.status) && (
                <form onSubmit={handleAddTracking} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5">
                  <div className="font-semibold flex items-center gap-1.5 text-[#0F172A]">
                    <MapPin className="w-3.5 h-3.5 text-[#3979C9]" /> Catat Titik Pelacakan
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={trackForm.eventType}
                      onChange={(e) => setTrackForm({ ...trackForm, eventType: e.target.value })}
                      className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="IN_TRANSIT">Dalam perjalanan</option>
                      <option value="ARRIVED_AT_HUB">Tiba di hub</option>
                      <option value="OUT_FOR_DELIVERY">Sedang diantar</option>
                      <option value="EXCEPTION">Pengecualian</option>
                    </select>
                    <input
                      type="text"
                      required
                      placeholder="Lokasi (mis. Hub Karawang)"
                      value={trackForm.locationLabel}
                      onChange={(e) => setTrackForm({ ...trackForm, locationLabel: e.target.value })}
                      className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Catatan pelacakan (opsional)"
                    value={trackForm.note}
                    onChange={(e) => setTrackForm({ ...trackForm, note: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  />
                  <Button type="submit" size="sm" variant="secondary">Simpan Pelacakan</Button>
                </form>
              )}
            </div>

            <div className={`space-y-3 ${subTab === 'tracking' ? 'opacity-90' : ''}`}>
              <div className="font-semibold text-[#0F172A] tabular-nums flex items-center gap-1.5">
                <span>
                  Bukti Pengiriman (Berangkat: {formatNumber(detail.dispatched_qty)} · Diterima: {formatNumber(detail.delivered_qty)} · Ditolak: {formatNumber(detail.rejected_qty)})
                </span>
                <InfoTooltip
                  title="Pencatatan POD"
                  content="Jumlah diterima otomatis memperbarui pemenuhan pesanan dealer dan menambah saldo kendaraan pada gudang dealer terkait."
                />
              </div>
              {hasPermission('logistics.write') &&
                ['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'EXCEPTION'].includes(detail.status) && (
                  <form onSubmit={handleRecordPod} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        placeholder="Nama Penerima"
                        value={podForm.receiverName}
                        onChange={(e) => setPodForm({ ...podForm, receiverName: e.target.value })}
                        className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                      />
                      <input
                        type="text"
                        required
                        placeholder="Jabatan Penerima"
                        value={podForm.receiverRole}
                        onChange={(e) => setPodForm({ ...podForm, receiverRole: e.target.value })}
                        className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold mb-0.5">Jumlah Diterima</label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={podForm.acceptedQty}
                          onChange={(e) => setPodForm({ ...podForm, acceptedQty: Number(e.target.value) })}
                          className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold mb-0.5">Jumlah Ditolak</label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={podForm.rejectedQty}
                          onChange={(e) => setPodForm({ ...podForm, rejectedQty: Number(e.target.value) })}
                          className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white font-mono"
                        />
                      </div>
                    </div>
                    {podForm.rejectedQty > 0 && (
                      <input
                        type="text"
                        required
                        placeholder="Catatan selisih / penolakan (wajib jika ditolak > 0)"
                        value={podForm.discrepancyNote}
                        onChange={(e) => setPodForm({ ...podForm, discrepancyNote: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                      />
                    )}
                    <Button type="submit" size="sm" variant="primary">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Catat POD
                    </Button>
                  </form>
                )}

              {(detail.pods || []).map((p: any) => (
                <div key={p.pod_id} className="p-3 bg-white border border-[#E2E8F0] rounded-lg">
                  <div className="font-mono font-bold text-[#15803D]">
                    {p.pod_number} · Diterima oleh {p.receiver_name}
                  </div>
                  <div className="text-[#475569] mt-0.5 tabular-nums">
                    Diterima {formatNumber(p.accepted_qty)} · Ditolak {formatNumber(p.rejected_qty)}
                    {p.discrepancy_note ? ` · ${p.discrepancy_note}` : ''}
                  </div>
                </div>
              ))}

              <AttachmentsPanel
                entityType="SHIPMENT"
                entityId={detail.shipment_id}
                title="Lampiran POD & Surat Jalan"
                canUpload={hasPermission('logistics.write')}
              />
            </div>
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'shipments') && (
        <Card
          title="Daftar Pengiriman"
          help="Estimasi CO2e menggunakan jarak skenario rute, berat total muatan berdasarkan parameter massa kendaraan (TOM16_VEHICLE_MASS), dan faktor emisi moda angkut."
        >
          {shipments.length === 0 ? (
            <EmptyState title="Belum ada pengiriman" description="Buat pengiriman dari alokasi kendaraan yang berstatus Direservasi atau Disetujui." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Nomor Pengiriman</th>
                    <th className="py-2.5 px-3 font-semibold">Rute</th>
                    <th className="py-2.5 px-3 font-semibold">Ekspedisi & Moda</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Terkirim / Rencana</th>
                    <th className="py-2.5 px-3 font-semibold">Estimasi CO2e</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {shipments.map((s) => (
                    <tr key={s.shipment_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono font-bold">
                        <Link to={`/app/logistics/shipments/${s.shipment_id}`} className="text-[#3979C9] hover:underline">
                          {s.shipment_number}
                        </Link>
                      </td>
                      <td className="py-2.5 px-3">
                        {s.warehouse_code} → {s.dealer_name}
                      </td>
                      <td className="py-2.5 px-3">
                        {s.carrier_name} · {formatDomainToken(s.transport_mode)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatNumber(s.delivered_qty)} / {formatNumber(s.planned_qty)}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#475569]">{formatCo2eDisplay(s.co2e_kg)}</td>
                      <td className="py-2.5 px-3"><StatusBadge status={s.status} /></td>
                      <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                        {hasPermission('logistics.write') && ['PLANNED', 'READY'].includes(s.status) && (
                          <>
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() =>
                                setConfirmAction({
                                  title: `Berangkatkan ${s.shipment_number}`,
                                  message: `Berangkatkan ${formatNumber(s.planned_qty)} unit melalui ${s.carrier_name}? Reservasi stok akan dikonsumsi dan dicatat pada buku besar persediaan.`,
                                  confirmLabel: 'Berangkatkan',
                                  variant: 'primary',
                                  onConfirm: () => handleDispatch(s.shipment_id),
                                })
                              }
                            >
                              <Send className="w-3 h-3" /> Berangkatkan
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setConfirmAction({
                                  title: `Batalkan ${s.shipment_number}`,
                                  message: `Batalkan pengiriman terencana ${s.shipment_number}?`,
                                  confirmLabel: 'Batalkan Pengiriman',
                                  variant: 'danger',
                                  onConfirm: () => handleCancelShipment(s.shipment_id),
                                })
                              }
                            >
                              <XCircle className="w-3 h-3" /> Batal
                            </Button>
                          </>
                        )}
                        <Link to={`/app/logistics/shipments/${s.shipment_id}`} className="text-[#3979C9] font-semibold hover:underline">
                          Lacak / POD →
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {(section === 'overview' || section === 'allocations') && (
          <Card title="Alokasi Kendaraan" className={section === 'allocations' ? 'lg:col-span-2' : ''}>
            {allocations.length === 0 ? (
              <EmptyState title="Belum ada alokasi kendaraan" description="Buat reservasi alokasi dari pesanan dealer yang sudah disetujui." />
            ) : (
              <div className="space-y-2.5 text-xs">
                {allocations.map((a) => (
                  <div key={a.allocation_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-mono font-bold text-[#0F172A]">
                        {a.allocation_number} · {a.model_code}
                      </div>
                      <div className="text-[#64748B] mt-0.5 tabular-nums">
                        Pesanan {a.dealer_order_number} ({a.dealer_name}) · {formatNumber(a.allocated_qty)} unit
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {hasPermission('logistics.write') && a.status === 'DRAFT' && (
                        <Button size="sm" variant="secondary" onClick={() => transitionAllocation(a.allocation_id, 'SUBMIT')}>
                          Ajukan
                        </Button>
                      )}
                      {hasPermission('logistics.approve') && a.status === 'PENDING_APPROVAL' && (
                        <>
                          <Button size="sm" variant="primary" onClick={() => transitionAllocation(a.allocation_id, 'APPROVE')}>
                            Setujui
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => {
                              setRejectAllocTarget(a);
                              setRejectAllocReason('');
                            }}
                          >
                            Tolak
                          </Button>
                        </>
                      )}
                      {hasPermission('logistics.write') && ['DRAFT', 'PENDING_APPROVAL', 'RESERVED'].includes(a.status) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setConfirmAction({
                              title: `Batalkan Alokasi ${a.allocation_number}`,
                              message: `Batalkan alokasi ${a.allocation_number} dan lepaskan reservasi stok kendaraan jadi?`,
                              confirmLabel: 'Batalkan Alokasi',
                              variant: 'danger',
                              onConfirm: () => transitionAllocation(a.allocation_id, 'CANCEL', 'Dibatalkan oleh logistik'),
                            })
                          }
                        >
                          Batal
                        </Button>
                      )}
                      <StatusBadge status={a.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {(section === 'overview' || section === 'routes') && (
          <Card
            title="Skenario Rute & Faktor Emisi"
            help="Faktor emisi (kg CO2e/ton-km) digunakan untuk menghitung estimasi emisi pengiriman. Kosongkan jika data faktor emisi belum tersedia."
            className={section === 'routes' ? 'lg:col-span-2' : ''}
          >
            {routes.length === 0 ? (
              <EmptyState title="Belum ada skenario rute" description="Tambahkan skenario rute antar gudang dan koridor distribusi dealer." />
            ) : (
              <div className="space-y-2.5 text-xs">
                {routes.map((r) => (
                  <div key={r.route_scenario_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-[#0F172A]">{r.scenario_code}</span>
                        <span className="font-mono tabular-nums text-[#1E4D8C]">
                          {formatDomainToken(r.transport_mode)} · {formatNumber(r.distance_km)} km · {formatNumber(r.estimated_hours)} jam
                        </span>
                        <StatusBadge status={r.is_active === 0 ? 'INACTIVE' : 'ACTIVE'} />
                      </div>
                      <div className="text-[#64748B] mt-0.5">
                        {r.destination_label} · Faktor emisi:{' '}
                        {r.emission_factor_kg_per_tkm != null
                          ? `${r.emission_factor_kg_per_tkm} kg/tkm`
                          : 'Belum diisi (CO2e tidak dihitung)'}
                      </div>
                      {r.notes && <div className="text-[11px] text-[#64748B] mt-0.5">{r.notes}</div>}
                    </div>
                    {hasPermission('logistics.write') && (
                      <Button size="sm" variant="ghost" title="Ubah skenario rute" onClick={() => setEditRoute({ ...r })}>
                        <Edit3 className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>

      <Modal open={allocModal} title="Reservasi Alokasi Kendaraan" onClose={() => setAllocModal(false)}>
        <form onSubmit={handleCreateAllocation} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Pesanan Dealer Disetujui</label>
            <select
              required
              value={allocForm.dealerOrderId}
              onChange={(e) => handleSelectAllocOrder(e.target.value)}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              {allocatableOrders.length === 0 && <option value="">Tidak ada pesanan dealer aktif</option>}
              {allocatableOrders.map((o) => (
                <option key={o.dealer_order_id} value={o.dealer_order_id}>
                  {o.order_number} — {o.dealer_name} ({formatStatusLabel(o.status)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Model Kendaraan</label>
            <select
              required
              value={allocForm.modelId}
              onChange={(e) => {
                const line = (selectedAllocOrder?.lines || []).find((l: any) => l.model_id === e.target.value);
                setAllocForm((prev) => ({
                  ...prev,
                  modelId: e.target.value,
                  allocatedQty: line
                    ? Math.max(1, Number(line.quantity) - Number(line.fulfilled_qty || 0))
                    : prev.allocatedQty,
                }));
              }}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              {(selectedAllocOrder?.lines || []).length > 0
                ? selectedAllocOrder.lines.map((l: any) => {
                    const rem = Math.max(0, Number(l.quantity) - Number(l.fulfilled_qty || 0));
                    return (
                      <option key={l.line_id || l.model_id} value={l.model_id}>
                        {l.model_code || l.model_id} {l.model_name ? `— ${l.model_name}` : ''} (Sisa {formatNumber(rem)} dari {formatNumber(l.quantity)})
                      </option>
                    );
                  })
                : (master.models || []).map((m: any) => (
                    <option key={m.model_id} value={m.model_id}>
                      {m.model_code} — {m.model_name}
                    </option>
                  ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Gudang Kendaraan Jadi</label>
              <select
                required
                value={allocForm.warehouseId}
                onChange={(e) => setAllocForm({ ...allocForm, warehouseId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {fgWarehouses.map((w: any) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    {w.warehouse_code} — {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Jumlah Dialokasikan</label>
              <input
                type="number"
                min={1}
                required
                value={allocForm.allocatedQty}
                onChange={(e) => setAllocForm({ ...allocForm, allocatedQty: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-[#475569]">
            <input
              type="checkbox"
              checked={allocForm.requireApproval}
              onChange={(e) => setAllocForm({ ...allocForm, requireApproval: e.target.checked })}
            />
            <span>Lewatkan antrean persetujuan logistik sebelum pengiriman</span>
          </label>
          <Button type="submit" variant="primary" className="w-full" disabled={!allocForm.dealerOrderId || !allocForm.modelId}>
            Simpan Reservasi Stok
          </Button>
        </form>
      </Modal>

      <Modal open={shpModal} title="Buat Rencana Pengiriman" onClose={() => setShpModal(false)}>
        <form onSubmit={handleCreateShipment} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Alokasi Direservasi</label>
            <select
              required
              value={shpForm.allocationId}
              onChange={(e) => setShpForm({ ...shpForm, allocationId: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              <option value="">Pilih alokasi...</option>
              {shippableAllocations.map((a) => (
                <option key={a.allocation_id} value={a.allocation_id}>
                  {a.allocation_number} ({a.model_code} × {formatNumber(a.allocated_qty)} · {a.dealer_name})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Ekspedisi</label>
              <select
                required
                value={shpForm.carrierId}
                onChange={(e) => setShpForm({ ...shpForm, carrierId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master.carriers || []).map((c: any) => (
                  <option key={c.carrier_id} value={c.carrier_id}>
                    {c.carrier_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Skenario Rute</label>
              <select
                required
                value={shpForm.routeScenarioId}
                onChange={(e) => setShpForm({ ...shpForm, routeScenarioId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {activeRoutes.map((r) => (
                  <option key={r.route_scenario_id} value={r.route_scenario_id}>
                    {r.scenario_code} ({formatDomainToken(r.transport_mode)} · {formatNumber(r.distance_km)} km)
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Rencana Berangkat</label>
              <input
                type="datetime-local"
                required
                value={shpForm.plannedDispatchAt}
                onChange={(e) => setShpForm({ ...shpForm, plannedDispatchAt: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Estimasi Tiba</label>
              <input
                type="datetime-local"
                required
                value={shpForm.promisedDeliveryAt}
                onChange={(e) => setShpForm({ ...shpForm, promisedDeliveryAt: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={!shpForm.allocationId}>
            Simpan Pengiriman
          </Button>
        </form>
      </Modal>

      <Modal open={routeModal} title="Tambah Skenario Rute" onClose={() => setRouteModal(false)}>
        <form onSubmit={handleCreateRoute} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Kode Rute</label>
              <input
                type="text"
                required
                value={routeForm.scenarioCode}
                onChange={(e) => setRouteForm({ ...routeForm, scenarioCode: e.target.value })}
                placeholder="RTE-JKT-ROAD"
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Gudang Asal</label>
              <select
                required
                value={routeForm.originWarehouseId}
                onChange={(e) => setRouteForm({ ...routeForm, originWarehouseId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master.warehouses || []).map((w: any) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    {w.warehouse_code} — {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Koridor Tujuan</label>
            <input
              type="text"
              required
              value={routeForm.destinationLabel}
              onChange={(e) => setRouteForm({ ...routeForm, destinationLabel: e.target.value })}
              placeholder="Hub Distribusi Dealer Regional"
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold mb-1">Moda</label>
              <select
                value={routeForm.transportMode}
                onChange={(e) => setRouteForm({ ...routeForm, transportMode: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="ROAD">Darat</option>
                <option value="RAIL">Kereta Api</option>
                <option value="SEA">Laut</option>
                <option value="MULTIMODAL">Multimoda</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Jarak (km)</label>
              <input
                type="number"
                min={1}
                required
                value={routeForm.distanceKm}
                onChange={(e) => setRouteForm({ ...routeForm, distanceKm: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Estimasi (Jam)</label>
              <input
                type="number"
                min={1}
                step="0.5"
                required
                value={routeForm.estimatedHours}
                onChange={(e) => setRouteForm({ ...routeForm, estimatedHours: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Emisi (kg/tkm)</label>
              <input
                type="number"
                min={0}
                step="0.001"
                value={routeForm.emissionFactorKgPerTkm}
                onChange={(e) => setRouteForm({ ...routeForm, emissionFactorKgPerTkm: e.target.value as any })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Catatan (Opsional)</label>
            <input
              type="text"
              value={routeForm.notes}
              onChange={(e) => setRouteForm({ ...routeForm, notes: e.target.value })}
              placeholder="Keterangan koridor atau sumber faktor emisi"
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <Button type="submit" variant="primary" className="w-full">Simpan Skenario Rute</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editRoute)} title={`Ubah Rute · ${editRoute?.scenario_code || ''}`} onClose={() => setEditRoute(null)}>
        {editRoute && (
          <form onSubmit={handleSaveRouteEdit} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Koridor Tujuan</label>
              <input
                type="text"
                required
                value={editRoute.destination_label || ''}
                onChange={(e) => setEditRoute({ ...editRoute, destination_label: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Jarak (km)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={editRoute.distance_km}
                  onChange={(e) => setEditRoute({ ...editRoute, distance_km: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Estimasi (Jam)</label>
                <input
                  type="number"
                  min={1}
                  step="0.5"
                  required
                  value={editRoute.estimated_hours}
                  onChange={(e) => setEditRoute({ ...editRoute, estimated_hours: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">kg CO2e/tkm</label>
                <input
                  type="number"
                  min={0}
                  step="0.001"
                  value={editRoute.emission_factor_kg_per_tkm ?? ''}
                  onChange={(e) => setEditRoute({ ...editRoute, emission_factor_kg_per_tkm: e.target.value })}
                  className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Catatan</label>
              <input
                type="text"
                value={editRoute.notes || ''}
                onChange={(e) => setEditRoute({ ...editRoute, notes: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <label className="flex items-center gap-2 text-[#475569]">
              <input
                type="checkbox"
                checked={editRoute.is_active === 1 || editRoute.is_active === true}
                onChange={(e) => setEditRoute({ ...editRoute, is_active: e.target.checked ? 1 : 0 })}
              />
              <span>Skenario rute aktif (tersedia saat membuat pengiriman)</span>
            </label>
            <Button type="submit" variant="primary" className="w-full">Simpan Perubahan</Button>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(rejectAllocTarget)}
        title={`Tolak Alokasi · ${rejectAllocTarget?.allocation_number || ''}`}
        onClose={() => setRejectAllocTarget(null)}
      >
        <form onSubmit={handleConfirmRejectAllocation} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Alasan Penolakan</label>
            <input
              type="text"
              required
              placeholder="Tuliskan alasan penolakan alokasi"
              value={rejectAllocReason}
              onChange={(e) => setRejectAllocReason(e.target.value)}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <Button type="submit" variant="danger" className="w-full">Tolak Alokasi</Button>
        </form>
      </Modal>

      <TraceabilityModal target={traceTarget} onClose={() => setTraceTarget(null)} />

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || 'Konfirmasi'}
        message={confirmAction?.message || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Konfirmasi'}
        variant={confirmAction?.variant || 'primary'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          confirmAction?.onConfirm();
          setConfirmAction(null);
        }}
      />
    </div>
  );
}
