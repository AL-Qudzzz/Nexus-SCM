import React, { useEffect, useState } from 'react';
import { CheckCircle2, Edit3, GitBranch, MapPin, Plus, Route, Send, ShieldCheck, Truck, XCircle } from 'lucide-react';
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
import { AttachmentsPanel, ConfirmModal, TraceabilityModal } from '../components/ui/EntityExtensions.tsx';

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
  const [resolveNote, setResolveNote] = useState('');
  const [confirmAction, setConfirmAction] = useState<{ title: string; message: string; variant?: 'primary' | 'danger' | 'amber'; onConfirm: () => void } | null>(null);
  const [traceTarget, setTraceTarget] = useState<{ entityType: string; entityId: string; label?: string } | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const [allocForm, setAllocForm] = useState({ dealerOrderId: 'DO-001', warehouseId: 'WH-002', modelId: 'MOD-001', allocatedQty: 5, requireApproval: false });
  const [shpForm, setShpForm] = useState({ allocationId: '', carrierId: 'CAR-001', routeScenarioId: 'RTE-001', plannedDispatchAt: '2026-10-12T08:00:00Z', promisedDeliveryAt: '2026-10-14T16:00:00Z' });
  const [routeForm, setRouteForm] = useState({
    scenarioCode: '',
    originWarehouseId: 'WH-002',
    destinationLabel: '',
    transportMode: 'ROAD',
    distanceKm: 320,
    estimatedHours: 6,
    emissionFactorKgPerTkm: 0.095,
    notes: '',
  });
  const [trackForm, setTrackForm] = useState({ eventType: 'IN_TRANSIT', locationLabel: 'Nagoya Expressway Hub', note: 'Carrier telemetry milestone' });
  const [podForm, setPodForm] = useState({ receiverName: '', receiverRole: 'Dealer Receiving Manager', acceptedQty: 0, rejectedQty: 0, discrepancyNote: '' });

  const load = () => {
    apiFetch<any[]>('/logistics/allocations').then(setAllocations).catch(() => {});
    apiFetch<any[]>('/logistics/shipments').then(setShipments).catch(() => {});
    apiFetch<any[]>('/logistics/route-scenarios').then(setRoutes).catch(() => {});
    apiFetch<any[]>('/demand/dealer-orders').then(setDealerOrders).catch(() => {});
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

  const handleCreateAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/logistics/allocations', { method: 'POST', body: allocForm });
      setAllocModal(false);
      setMsg({
        tone: 'success',
        text: allocForm.requireApproval
          ? 'Allocation submitted for Logistics approval.'
          : 'Vehicle allocation reserved against finished goods balance.',
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Allocation failed.' });
    }
  };

  const transitionAllocation = async (allocationId: string, action: string, comment?: string) => {
    setMsg(null);
    try {
      await apiFetch(`/logistics/allocations/${allocationId}/transition`, {
        method: 'POST',
        body: { action, comment },
      });
      setMsg({ tone: 'success', text: `Allocation ${formatDomainToken(action).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Allocation transition failed.' });
    }
  };

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/logistics/route-scenarios', { method: 'POST', body: routeForm });
      setRouteModal(false);
      setRouteForm({ ...routeForm, scenarioCode: '', destinationLabel: '', notes: '' });
      setMsg({ tone: 'success', text: 'Route scenario created.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to create route scenario.' });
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
          distanceKm: Number(editRoute.distance_km),
          estimatedHours: Number(editRoute.estimated_hours),
          emissionFactorKgPerTkm: editRoute.emission_factor_kg_per_tkm === '' ? null : Number(editRoute.emission_factor_kg_per_tkm),
          isActive: editRoute.is_active === 1 || editRoute.is_active === true,
        },
      });
      setEditRoute(null);
      setMsg({ tone: 'success', text: 'Route scenario updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to update route scenario.' });
    }
  };

  const handleCreateShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/logistics/shipments', { method: 'POST', body: shpForm });
      setShpModal(false);
      setMsg({ tone: 'success', text: 'Shipment planned and ready for carrier dispatch.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Shipment creation failed.' });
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
      setMsg({ tone: 'success', text: `Shipment ${updated.shipment_number} dispatched and reservation consumed.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Dispatch failed.' });
    }
  };

  const handleCancelShipment = async (id: string) => {
    setMsg(null);
    try {
      const updated = await apiFetch<any>(`/logistics/shipments/${id}/cancel`, {
        method: 'POST',
        body: { reason: 'Cancelled by Logistics Coordinator' },
      });
      if (detail?.shipment_id === id) setDetail(updated);
      setMsg({ tone: 'success', text: `Shipment ${updated.shipment_number} cancelled.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Cancellation failed.' });
    }
  };

  const handleResolveException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setMsg(null);
    try {
      const updated = await apiFetch<any>(`/logistics/shipments/${detail.shipment_id}/resolve-exception`, {
        method: 'POST',
        body: { resolutionNote: resolveNote, locationLabel: 'Regional Carrier Hub' },
      });
      setDetail(updated);
      setResolveNote('');
      setMsg({ tone: 'success', text: `Exception resolved for ${updated.shipment_number}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to resolve exception.' });
    }
  };

  const handleAddTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setMsg(null);
    try {
      const updated = await apiFetch(`/logistics/shipments/${detail.shipment_id}/tracking`, {
        method: 'POST',
        body: trackForm,
      });
      setDetail(updated);
      setMsg({ tone: 'success', text: `Tracking milestone (${formatStatusLabel(trackForm.eventType)}) recorded.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Tracking event failed.' });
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
        body: podForm,
      });
      setDetail(updated);
      setMsg({ tone: 'success', text: `Proof of delivery recorded (${formatStatusLabel(updated.status)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Proof of delivery recording failed.' });
    }
  };

  if (!master) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shipments, Allocations & Proof of Delivery"
        subtitle="Allocations reserve finished vehicles; dispatch deducts warehouse stock; proof of delivery updates dealer fulfillment."
        actions={
          hasPermission('logistics.write') && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="secondary" onClick={() => setRouteModal(true)}><Route className="w-4 h-4" /> New Route</Button>
              <Button variant="secondary" onClick={() => setAllocModal(true)}><Plus className="w-4 h-4" /> Reserve Allocation</Button>
              <Button variant="primary" onClick={() => setShpModal(true)}><Truck className="w-4 h-4" /> Create Shipment</Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'overview', label: 'All Fulfillment' },
          { key: 'shipments', label: 'Shipments' },
          { key: 'allocations', label: 'Vehicle Allocations' },
          { key: 'routes', label: 'Route Scenarios' },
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
          title={`Shipment Control · ${detail.shipment_number}`}
          subtitle={`${detail.model_code} (${detail.planned_qty} units) · ${detail.warehouse_code} → ${detail.dealer_name} · CO2e: ${detail.co2e_label}`}
          action={
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setTraceTarget({ entityType: 'SHIPMENT', entityId: detail.shipment_id, label: detail.shipment_number })}>
                <GitBranch className="w-3.5 h-3.5" /> Traceability
              </Button>
              <StatusBadge status={detail.status} />
            </div>
          }
        >
          <div className="flex flex-wrap items-center gap-2 mb-4 pb-3 border-b border-[#EEF2F6] text-xs">
            <Link
              to={`/app/logistics/shipments/${detail.shipment_id}`}
              className={`px-2.5 py-1 rounded-md font-semibold ${subTab === 'overview' ? 'bg-[#1E4D8C] text-white' : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'}`}
            >
              Overview & Attachments
            </Link>
            <Link
              to={`/app/logistics/shipments/${detail.shipment_id}/tracking`}
              className={`px-2.5 py-1 rounded-md font-semibold ${subTab === 'tracking' ? 'bg-[#1E4D8C] text-white' : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'}`}
            >
              Tracking Timeline
            </Link>
            <Link
              to={`/app/logistics/shipments/${detail.shipment_id}/pod`}
              className={`px-2.5 py-1 rounded-md font-semibold ${subTab === 'pod' ? 'bg-[#1E4D8C] text-white' : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'}`}
            >
              Proof of Delivery
            </Link>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className={`space-y-3 ${subTab === 'pod' ? 'lg:order-2 opacity-90' : ''}`}>
              <div className="font-semibold text-[#0F172A]">Transit Tracking Timeline</div>
              <div className="space-y-1.5">
                {(detail.trackingEvents || []).length === 0 ? (
                  <p className="text-[#64748B]">Awaiting carrier dispatch.</p>
                ) : (
                  detail.trackingEvents.map((ev: any) => (
                    <div key={ev.tracking_event_id} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-3">
                      <div>
                        <span className="font-semibold text-[#1E4D8C]">{formatStatusLabel(ev.event_type)}</span>
                        <span className="ml-2 text-[#0F172A]">{ev.location_label}</span>
                        <div className="text-[11px] text-[#64748B] mt-0.5">{ev.note}</div>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-[#64748B] shrink-0">{ev.event_timestamp.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                  ))
                )}
              </div>

              {hasPermission('logistics.write') && detail.status === 'EXCEPTION' && (
                <form onSubmit={handleResolveException} className="p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl space-y-2">
                  <div className="font-semibold text-[#92400E] flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" /> Resolve Carrier Exception
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Resolution summary (returns shipment to IN_TRANSIT)"
                    value={resolveNote}
                    onChange={(e) => setResolveNote(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  />
                  <Button type="submit" size="sm" variant="amber">Resolve & Resume Transit</Button>
                </form>
              )}

              {hasPermission('logistics.write') && ['DISPATCHED', 'IN_TRANSIT', 'EXCEPTION'].includes(detail.status) && (
                <form onSubmit={handleAddTracking} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5">
                  <div className="font-semibold flex items-center gap-1.5 text-[#0F172A]">
                    <MapPin className="w-3.5 h-3.5 text-[#3979C9]" /> Add Tracking Milestone
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select value={trackForm.eventType} onChange={(e) => setTrackForm({ ...trackForm, eventType: e.target.value })} className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white">
                      <option value="IN_TRANSIT">In transit</option>
                      <option value="ARRIVED_AT_HUB">Arrived at hub</option>
                      <option value="OUT_FOR_DELIVERY">Out for delivery</option>
                      <option value="EXCEPTION">Exception</option>
                    </select>
                    <input type="text" required value={trackForm.locationLabel} onChange={(e) => setTrackForm({ ...trackForm, locationLabel: e.target.value })} className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white" />
                  </div>
                  <Button type="submit" size="sm" variant="secondary">Record Milestone</Button>
                </form>
              )}
            </div>

            <div className={`space-y-3 ${subTab === 'tracking' ? 'opacity-90' : ''}`}>
              <div className="font-semibold text-[#0F172A] tabular-nums">
                Proof of Delivery (Dispatched: {detail.dispatched_qty} · Accepted: {detail.delivered_qty} · Rejected: {detail.rejected_qty})
              </div>
              {hasPermission('logistics.write') && ['DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'EXCEPTION'].includes(detail.status) && (
                <form onSubmit={handleRecordPod} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" required placeholder="Receiver Name" value={podForm.receiverName} onChange={(e) => setPodForm({ ...podForm, receiverName: e.target.value })} className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white" />
                    <input type="text" required placeholder="Receiver Role" value={podForm.receiverRole} onChange={(e) => setPodForm({ ...podForm, receiverRole: e.target.value })} className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold mb-0.5">Accepted Qty</label>
                      <input type="number" min={0} required value={podForm.acceptedQty} onChange={(e) => setPodForm({ ...podForm, acceptedQty: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white font-mono" />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-0.5">Rejected Qty</label>
                      <input type="number" min={0} required value={podForm.rejectedQty} onChange={(e) => setPodForm({ ...podForm, rejectedQty: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white font-mono" />
                    </div>
                  </div>
                  {podForm.rejectedQty > 0 && (
                    <input type="text" required placeholder="Discrepancy note (required when rejected > 0)" value={podForm.discrepancyNote} onChange={(e) => setPodForm({ ...podForm, discrepancyNote: e.target.value })} className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white" />
                  )}
                  <Button type="submit" size="sm" variant="primary">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Record Proof of Delivery
                  </Button>
                </form>
              )}

              {(detail.pods || []).map((p: any) => (
                <div key={p.pod_id} className="p-3 bg-white border border-[#E2E8F0] rounded-lg">
                  <div className="font-mono font-bold text-[#15803D]">{p.pod_number} · Signed by {p.receiver_name}</div>
                  <div className="text-[#475569] mt-0.5 tabular-nums">Accepted {p.accepted_qty} · Rejected {p.rejected_qty} {p.discrepancy_note ? `· ${p.discrepancy_note}` : ''}</div>
                </div>
              ))}

              <AttachmentsPanel
                entityType="SHIPMENT"
                entityId={detail.shipment_id}
                title="POD & Waybill Attachments"
                canUpload={hasPermission('logistics.write')}
              />
            </div>
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'shipments') && (
        <Card title="Shipments">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Shipment</th>
                  <th className="py-2.5 px-3 font-semibold">Route</th>
                  <th className="py-2.5 px-3 font-semibold">Carrier & Mode</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Delivered / Planned</th>
                  <th className="py-2.5 px-3 font-semibold">CO2e Estimate</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {shipments.map((s) => (
                  <tr key={s.shipment_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold">
                      <Link to={`/app/logistics/shipments/${s.shipment_id}`} className="text-[#3979C9] hover:underline">{s.shipment_number}</Link>
                    </td>
                    <td className="py-2.5 px-3">{s.warehouse_code} → {s.dealer_name}</td>
                    <td className="py-2.5 px-3">{s.carrier_name} · {formatDomainToken(s.transport_mode)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{s.delivered_qty} / {s.planned_qty}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[#475569]">{s.co2e_label}</td>
                    <td className="py-2.5 px-3"><StatusBadge status={s.status} /></td>
                    <td className="py-2.5 px-3 text-right space-x-2 whitespace-nowrap">
                      {hasPermission('logistics.write') && ['PLANNED', 'READY'].includes(s.status) && (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() =>
                              setConfirmAction({
                                title: `Dispatch Shipment ${s.shipment_number}`,
                                message: `Dispatch ${s.shipment_number} (${s.planned_qty} units) via ${s.carrier_name}? This consumes the inventory reservation and posts a dispatch ledger entry.`,
                                variant: 'primary',
                                onConfirm: () => handleDispatch(s.shipment_id),
                              })
                            }
                          >
                            <Send className="w-3 h-3" /> Dispatch
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setConfirmAction({
                                title: `Cancel Shipment ${s.shipment_number}`,
                                message: `Cancel planned shipment ${s.shipment_number}?`,
                                variant: 'danger',
                                onConfirm: () => handleCancelShipment(s.shipment_id),
                              })
                            }
                          >
                            <XCircle className="w-3 h-3" /> Cancel
                          </Button>
                        </>
                      )}
                      <Link to={`/app/logistics/shipments/${s.shipment_id}`} className="text-[#3979C9] font-semibold hover:underline">Track / POD →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {(section === 'overview' || section === 'allocations') && (
          <Card title="Vehicle Allocations" className={section === 'allocations' ? 'lg:col-span-2' : ''}>
            <div className="space-y-2.5 text-xs">
              {allocations.map((a) => (
                <div key={a.allocation_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-[#0F172A]">{a.allocation_number} · {a.model_code}</div>
                    <div className="text-[#64748B] mt-0.5">Order {a.dealer_order_number} ({a.dealer_name}) · {a.allocated_qty} units</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {hasPermission('logistics.write') && a.status === 'DRAFT' && (
                      <Button size="sm" variant="secondary" onClick={() => transitionAllocation(a.allocation_id, 'SUBMIT')}>Submit</Button>
                    )}
                    {hasPermission('logistics.approve') && a.status === 'PENDING_APPROVAL' && (
                      <>
                        <Button size="sm" variant="primary" onClick={() => transitionAllocation(a.allocation_id, 'APPROVE')}>Approve</Button>
                        <Button size="sm" variant="danger" onClick={() => transitionAllocation(a.allocation_id, 'REJECT', 'Allocation rejected')}>Reject</Button>
                      </>
                    )}
                    {hasPermission('logistics.write') && ['DRAFT', 'PENDING_APPROVAL', 'RESERVED'].includes(a.status) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setConfirmAction({
                            title: `Cancel Allocation ${a.allocation_number}`,
                            message: `Cancel allocation ${a.allocation_number} and release any reserved finished goods?`,
                            variant: 'danger',
                            onConfirm: () => transitionAllocation(a.allocation_id, 'CANCEL', 'Cancelled'),
                          })
                        }
                      >
                        Cancel
                      </Button>
                    )}
                    <StatusBadge status={a.status} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        {(section === 'overview' || section === 'routes') && (
          <Card title="Route Scenarios & Emission Factors" className={section === 'routes' ? 'lg:col-span-2' : ''}>
            <div className="space-y-2.5 text-xs">
              {routes.map((r) => (
                <div key={r.route_scenario_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#0F172A]">{r.scenario_code}</span>
                      <span className="font-mono tabular-nums text-[#1E4D8C]">{formatDomainToken(r.transport_mode)} · {r.distance_km} km</span>
                    </div>
                    <div className="text-[#64748B] mt-0.5">
                      {r.destination_label} · Emission Factor: {r.emission_factor_kg_per_tkm ? `${r.emission_factor_kg_per_tkm} kg/tkm` : 'Incomplete (CO2e not calculated)'}
                    </div>
                  </div>
                  {hasPermission('logistics.write') && (
                    <Button size="sm" variant="ghost" onClick={() => setEditRoute({ ...r })}>
                      <Edit3 className="w-3 h-3" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>

      <Modal open={allocModal} title="Reserve Vehicle Allocation" onClose={() => setAllocModal(false)}>
        <form onSubmit={handleCreateAllocation} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Approved Dealer Order</label>
            <select value={allocForm.dealerOrderId} onChange={(e) => setAllocForm({ ...allocForm, dealerOrderId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
              {dealerOrders.filter((o) => ['APPROVED', 'PLANNED'].includes(o.status)).map((o) => (
                <option key={o.dealer_order_id} value={o.dealer_order_id}>{o.order_number} — {o.dealer_name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Finished Goods Yard</label>
              <select value={allocForm.warehouseId} onChange={(e) => setAllocForm({ ...allocForm, warehouseId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master.warehouses || []).filter((w: any) => w.warehouse_type === 'FINISHED_GOODS').map((w: any) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Allocated Qty</label>
              <input type="number" min={1} required value={allocForm.allocatedQty} onChange={(e) => setAllocForm({ ...allocForm, allocatedQty: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-[#475569]">
            <input
              type="checkbox"
              checked={allocForm.requireApproval}
              onChange={(e) => setAllocForm({ ...allocForm, requireApproval: e.target.checked })}
            />
            <span>Route through Logistics Approval queue before shipment</span>
          </label>
          <Button type="submit" variant="primary" className="w-full">Reserve Stock</Button>
        </form>
      </Modal>

      <Modal open={shpModal} title="Plan Carrier Shipment" onClose={() => setShpModal(false)}>
        <form onSubmit={handleCreateShipment} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Reserved Allocation</label>
            <select required value={shpForm.allocationId} onChange={(e) => setShpForm({ ...shpForm, allocationId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
              <option value="">Select reserved allocation...</option>
              {allocations.filter((a) => a.status === 'RESERVED').map((a) => (
                <option key={a.allocation_id} value={a.allocation_id}>{a.allocation_number} ({a.model_code} × {a.allocated_qty})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Carrier</label>
              <select value={shpForm.carrierId} onChange={(e) => setShpForm({ ...shpForm, carrierId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master.carriers || []).map((c: any) => <option key={c.carrier_id} value={c.carrier_id}>{c.carrier_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Route Scenario</label>
              <select value={shpForm.routeScenarioId} onChange={(e) => setShpForm({ ...shpForm, routeScenarioId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {routes.filter((r) => r.is_active !== 0).map((r) => <option key={r.route_scenario_id} value={r.route_scenario_id}>{r.scenario_code}</option>)}
              </select>
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Create Shipment</Button>
        </form>
      </Modal>

      <Modal open={routeModal} title="Create Route Scenario" onClose={() => setRouteModal(false)}>
        <form onSubmit={handleCreateRoute} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Scenario Code</label>
              <input type="text" required value={routeForm.scenarioCode} onChange={(e) => setRouteForm({ ...routeForm, scenarioCode: e.target.value })} placeholder="RTE-TYO-RAIL" className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Origin Warehouse</label>
              <select value={routeForm.originWarehouseId} onChange={(e) => setRouteForm({ ...routeForm, originWarehouseId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master.warehouses || []).map((w: any) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Destination Corridor</label>
            <input type="text" required value={routeForm.destinationLabel} onChange={(e) => setRouteForm({ ...routeForm, destinationLabel: e.target.value })} placeholder="Tokyo Regional Dealer Hub" className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Mode</label>
              <select value={routeForm.transportMode} onChange={(e) => setRouteForm({ ...routeForm, transportMode: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                <option value="ROAD">Road</option>
                <option value="RAIL">Rail</option>
                <option value="SEA">Sea</option>
                <option value="MULTIMODAL">Multimodal</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Distance (km)</label>
              <input type="number" min={1} required value={routeForm.distanceKm} onChange={(e) => setRouteForm({ ...routeForm, distanceKm: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Emission (kg/tkm)</label>
              <input type="number" min={0} step="0.001" value={routeForm.emissionFactorKgPerTkm} onChange={(e) => setRouteForm({ ...routeForm, emissionFactorKgPerTkm: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Save Route Scenario</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editRoute)} title={`Edit Route · ${editRoute?.scenario_code || ''}`} onClose={() => setEditRoute(null)}>
        {editRoute && (
          <form onSubmit={handleSaveRouteEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold mb-1">Distance (km)</label>
                <input type="number" min={1} required value={editRoute.distance_km} onChange={(e) => setEditRoute({ ...editRoute, distance_km: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Transit Hours</label>
                <input type="number" min={1} required value={editRoute.estimated_hours} onChange={(e) => setEditRoute({ ...editRoute, estimated_hours: Number(e.target.value) })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">kg CO2e/tkm</label>
                <input type="number" min={0} step="0.001" value={editRoute.emission_factor_kg_per_tkm ?? ''} onChange={(e) => setEditRoute({ ...editRoute, emission_factor_kg_per_tkm: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
            </div>
            <Button type="submit" variant="primary" className="w-full">Update Route Scenario</Button>
          </form>
        )}
      </Modal>

      <TraceabilityModal target={traceTarget} onClose={() => setTraceTarget(null)} />

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel="Confirm"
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
