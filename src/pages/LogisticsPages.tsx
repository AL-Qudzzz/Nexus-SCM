import React, { useEffect, useState } from 'react';
import { CheckCircle2, MapPin, Plus, Send, Truck } from 'lucide-react';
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

export function LogisticsShipmentsPage({ detailShipmentId }: { detailShipmentId?: string }) {
  const { hasPermission } = useAuth();
  const [allocations, setAllocations] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);
  const [routes, setRoutes] = useState<any[]>([]);
  const [dealerOrders, setDealerOrders] = useState<any[]>([]);
  const [master, setMaster] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);

  const [allocModal, setAllocModal] = useState(false);
  const [shpModal, setShpModal] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [allocForm, setAllocForm] = useState({ dealerOrderId: 'DO-001', warehouseId: 'WH-002', modelId: 'MOD-001', allocatedQty: 5 });
  const [shpForm, setShpForm] = useState({ allocationId: '', carrierId: 'CAR-001', routeScenarioId: 'RTE-001', plannedDispatchAt: '2026-10-12T08:00:00Z', promisedDeliveryAt: '2026-10-14T16:00:00Z' });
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
      setMsg({ tone: 'success', text: 'Vehicle allocation reserved against finished goods balance.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Allocation failed.' });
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
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setAllocModal(true)}><Plus className="w-4 h-4" /> Reserve Allocation</Button>
              <Button variant="primary" onClick={() => setShpModal(true)}><Truck className="w-4 h-4" /> Create Shipment</Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {detail && (
        <Card
          title={`Shipment Control · ${detail.shipment_number}`}
          subtitle={`${detail.model_code} (${detail.planned_qty} units) · ${detail.warehouse_code} → ${detail.dealer_name} · CO2e: ${detail.co2e_label}`}
          action={<StatusBadge status={detail.status} />}
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
            <div className="space-y-3">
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

            <div className="space-y-3">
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
            </div>
          </div>
        </Card>
      )}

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
                  <td className="py-2.5 px-3 text-right space-x-2">
                    {hasPermission('logistics.write') && ['PLANNED', 'READY'].includes(s.status) && (
                      <Button size="sm" variant="primary" onClick={() => handleDispatch(s.shipment_id)}>
                        <Send className="w-3 h-3" /> Dispatch
                      </Button>
                    )}
                    <Link to={`/app/logistics/shipments/${s.shipment_id}`} className="text-[#3979C9] font-semibold hover:underline">Track / POD →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Vehicle Allocations">
          <div className="space-y-2.5 text-xs">
            {allocations.map((a) => (
              <div key={a.allocation_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between">
                <div>
                  <div className="font-mono font-bold text-[#0F172A]">{a.allocation_number} · {a.model_code}</div>
                  <div className="text-[#64748B] mt-0.5">Order {a.dealer_order_number} ({a.dealer_name}) · {a.allocated_qty} units</div>
                </div>
                <StatusBadge status={a.status} />
              </div>
            ))}
          </div>
        </Card>

        <Card title="Route Scenarios & Emission Factors">
          <div className="space-y-2.5 text-xs">
            {routes.map((r) => (
              <div key={r.route_scenario_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[#0F172A]">{r.scenario_code}</span>
                  <span className="font-mono tabular-nums text-[#1E4D8C]">{formatDomainToken(r.transport_mode)} · {r.distance_km} km</span>
                </div>
                <div className="text-[#64748B] mt-0.5">
                  Emission Factor: {r.emission_factor_kg_per_tkm ? `${r.emission_factor_kg_per_tkm} kg/tkm` : 'Incomplete (CO2e not calculated)'}
                </div>
              </div>
            ))}
          </div>
        </Card>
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
                {routes.map((r) => <option key={r.route_scenario_id} value={r.route_scenario_id}>{r.scenario_code}</option>)}
              </select>
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Create Shipment</Button>
        </form>
      </Modal>
    </div>
  );
}
