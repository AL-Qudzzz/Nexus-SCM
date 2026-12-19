import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, LogOut, PackageCheck, ShieldAlert } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken } from '../lib/format.ts';
import { Link, useRouter } from '../lib/router.tsx';
import {
  AlertBanner,
  Button,
  Card,
  KpiCard,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { AccountSecurityPanel, AttachmentsPanel } from '../components/ui/EntityExtensions.tsx';

export function SupplierPortalShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { pathname, navigate } = useRouter();

  return (
    <div className="min-h-screen bg-[#F4F7FC] flex flex-col">
      <header className="bg-white border-b border-[#E2E8F0] h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Link to="/supplier/dashboard" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg bg-[#1E4D8C] text-white flex items-center justify-center font-bold text-xs font-display">
              sn
            </div>
            <span className="font-display font-bold text-[15px] tracking-[-0.02em] text-[#0F172A]">
              scmnexus. <span className="font-medium text-[#64748B]">· Supplier Portal</span>
            </span>
          </Link>
          <nav className="hidden md:flex items-center gap-5 text-xs font-medium text-[#475569]">
            <Link to="/supplier/dashboard" className={`whitespace-nowrap ${pathname === '/supplier/dashboard' ? 'text-[#1E4D8C] font-semibold' : 'hover:text-[#0F172A]'}`}>Dashboard</Link>
            <Link to="/supplier/purchase-orders" className={`whitespace-nowrap ${pathname.startsWith('/supplier/purchase-orders') ? 'text-[#1E4D8C] font-semibold' : 'hover:text-[#0F172A]'}`}>Purchase Orders</Link>
            <Link to="/supplier/corrective-actions" className={`whitespace-nowrap ${pathname.startsWith('/supplier/corrective-actions') ? 'text-[#1E4D8C] font-semibold' : 'hover:text-[#0F172A]'}`}>Corrective Actions</Link>
            <Link to="/supplier/profile" className={`whitespace-nowrap ${pathname === '/supplier/profile' ? 'text-[#1E4D8C] font-semibold' : 'hover:text-[#0F172A]'}`}>Supplier Profile</Link>
          </nav>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <span className="text-xs text-[#64748B] hidden sm:inline">{user?.displayName}</span>
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              await logout();
              navigate('/login');
            }}
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </Button>
        </div>
      </header>
      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6">{children}</main>
    </div>
  );
}

export function SupplierDashboardPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch('/supplier-portal/dashboard').then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <AlertBanner tone="error" message={error} />;
  if (!data) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={data.supplier.supplier_name}
        subtitle={`Confirm inbound delivery dates and respond to corrective actions for ${data.supplier.supplier_code}.`}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard label="Assigned Purchase Orders" value={data.purchaseOrders.length} meta="Scoped to your account" tone="blue" />
        <KpiCard label="Open Corrective Actions" value={data.correctiveActions.filter((c: any) => c.status !== 'CLOSED').length} meta="Awaiting submission or review" tone="amber" />
        <KpiCard label="Qualified Parts" value={data.supplier.parts.length} meta="Active lead-time agreements" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Recent Purchase Orders" action={<Link to="/supplier/purchase-orders" className="text-xs text-[#3979C9] font-semibold hover:underline">View all →</Link>}>
          <div className="divide-y divide-[#EEF2F6]">
            {data.purchaseOrders.map((po: any) => (
              <div key={po.po_id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <Link to={`/supplier/purchase-orders/${po.po_id}`} className="font-mono font-bold text-[#3979C9] hover:underline">
                    {po.po_number}
                  </Link>
                  <div className="text-[#64748B] mt-0.5">Expected {po.expected_delivery_date} · Target {po.warehouse_code}</div>
                </div>
                <StatusBadge status={po.status} />
              </div>
            ))}
          </div>
        </Card>

        <Card title="Assigned Corrective Actions" action={<Link to="/supplier/corrective-actions" className="text-xs text-[#3979C9] font-semibold hover:underline">View all →</Link>}>
          <div className="divide-y divide-[#EEF2F6]">
            {data.correctiveActions.map((c: any) => (
              <div key={c.action_id} className="py-3 flex items-center justify-between text-xs">
                <div>
                  <Link to={`/supplier/corrective-actions/${c.action_id}`} className="font-mono font-bold text-[#3979C9] hover:underline">
                    {c.action_number}
                  </Link>
                  <div className="text-[#475569] mt-0.5">{c.title}</div>
                </div>
                <StatusBadge status={c.status} />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function SupplierPurchaseOrdersPage({ poId }: { poId?: string }) {
  const [orders, setOrders] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [confForm, setConfForm] = useState({ poLineId: '', confirmationType: 'FULL', confirmedQty: 0, etaDate: '2026-10-18', exceptionNote: '' });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const load = () => {
    apiFetch<any[]>('/supplier-portal/purchase-orders').then(setOrders).catch(() => {});
    if (poId) {
      apiFetch<any>(`/supplier-portal/purchase-orders/${poId}`)
        .then((po) => {
          setSelected(po);
          if (po?.lines?.[0]) {
            setConfForm((prev) => {
              const currentValid = (po.lines || []).find((l: any) => l.po_line_id === prev.poLineId);
              const line = currentValid || po.lines[0];
              return {
                ...prev,
                poLineId: line.po_line_id,
                confirmedQty: Math.max(0, Number(line.ordered_qty) - Number(line.received_qty || 0)),
              };
            });
          }
        })
        .catch((e) => setMsg({ tone: 'error', text: e.message }));
    } else {
      setSelected(null);
    }
  };

  useEffect(() => {
    load();
  }, [poId]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setMsg(null);
    try {
      const updated = await apiFetch(`/supplier-portal/purchase-orders/${selected.po_id}/confirmations`, {
        method: 'POST',
        body: confForm,
      });
      setSelected(updated);
      setMsg({
        tone: 'success',
        text: 'Delivery confirmation submitted for warehouse scheduling.',
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Confirmation failed.' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assigned Purchase Orders"
        subtitle="Only purchase orders issued directly to your supplier account appear here."
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {selected && (
        <Card title={`Confirm PO ${selected.po_number}`} subtitle={`Destination: ${selected.warehouse_name}`} action={<StatusBadge status={selected.status} />}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2 text-xs">
              <div className="font-semibold text-[#0F172A]">Order Lines</div>
              {(selected.lines || []).map((l: any) => (
                <div key={l.po_line_id} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="font-mono font-bold text-[#0F172A]">{l.part_code} — {l.part_name}</div>
                  <div className="font-mono tabular-nums text-[#475569] mt-1">
                    Ordered: {l.ordered_qty} · Confirmed: {l.confirmed_qty} · Received: {l.received_qty}
                  </div>
                </div>
              ))}
              {(selected.confirmations || []).length > 0 && (
                <div className="pt-2">
                  <div className="font-semibold text-[#0F172A] mb-1">Confirmation History</div>
                  {selected.confirmations.map((c: any) => (
                    <div key={c.confirmation_id} className="p-2.5 bg-white border border-[#E2E8F0] rounded-lg text-xs mb-1.5">
                      <span className="font-medium text-[#0F172A]">{formatDomainToken(c.confirmation_type)}</span>
                      <span className="text-[#475569] font-mono tabular-nums"> · Qty {c.confirmed_qty} · ETA {c.eta_date} ({c.submitted_at.slice(0, 10)})</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleConfirm} className="space-y-3 text-xs bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
              <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
                <PackageCheck className="w-4 h-4 text-[#3979C9]" /> Submit Inbound Confirmation
              </div>
              <div>
                <label className="block font-semibold mb-1">PO Line Item</label>
                <select
                  value={confForm.poLineId}
                  onChange={(e) => {
                    const line = (selected.lines || []).find((l: any) => l.po_line_id === e.target.value);
                    setConfForm({
                      ...confForm,
                      poLineId: e.target.value,
                      confirmedQty: line ? Math.max(0, Number(line.ordered_qty) - Number(line.received_qty || 0)) : confForm.confirmedQty,
                    });
                  }}
                  className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {(selected.lines || []).map((l: any) => (
                    <option key={l.po_line_id} value={l.po_line_id}>
                      {l.part_code} — {l.part_name} (Ordered {l.ordered_qty}, Received {l.received_qty})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Confirmation Type</label>
                  <select value={confForm.confirmationType} onChange={(e) => setConfForm({ ...confForm, confirmationType: e.target.value })} className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white">
                    <option value="FULL">Full delivery</option>
                    <option value="PARTIAL">Partial delivery</option>
                    <option value="EXCEPTION">Delivery exception</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Confirmed Qty</label>
                  <input type="number" min={0} required value={confForm.confirmedQty} onChange={(e) => setConfForm({ ...confForm, confirmedQty: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white" />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Promised Arrival Date</label>
                <input type="date" required value={confForm.etaDate} onChange={(e) => setConfForm({ ...confForm, etaDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Notes / Exception Reason</label>
                <input type="text" value={confForm.exceptionNote} onChange={(e) => setConfForm({ ...confForm, exceptionNote: e.target.value })} className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white" />
              </div>
              <Button type="submit" variant="primary" className="w-full">
                <CheckCircle2 className="w-3.5 h-3.5" /> Submit Confirmation
              </Button>
            </form>
          </div>
          <div className="mt-5">
            <AttachmentsPanel
              entityType="PURCHASE_ORDER"
              entityId={selected.po_id}
              canUpload={true}
              title="Delivery Documents & Packing Slips"
            />
          </div>
        </Card>
      )}

      <Card title="All Assigned Purchase Orders">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3 font-semibold">PO Number</th>
                <th className="py-2.5 px-3 font-semibold">Warehouse</th>
                <th className="py-2.5 px-3 font-semibold">Expected Date</th>
                <th className="py-2.5 px-3 font-semibold">Lines</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {orders.map((po) => (
                <tr key={po.po_id} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{po.po_number}</td>
                  <td className="py-2.5 px-3">{po.warehouse_name}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{po.expected_delivery_date}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums">{(po.lines || []).map((l: any) => `${l.part_code} (${l.ordered_qty})`).join(', ')}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={po.status} /></td>
                  <td className="py-2.5 px-3 text-right">
                    <Link to={`/supplier/purchase-orders/${po.po_id}`} className="text-[#3979C9] font-semibold hover:underline">Confirm / View →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function SupplierCorrectiveActionsPage({ actionId }: { actionId?: string }) {
  const [cars, setCars] = useState<any[]>([]);
  const [responseMap, setResponseMap] = useState<Record<string, { text: string; ref: string }>>({});
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const load = () => {
    apiFetch<any[]>('/supplier-portal/corrective-actions').then(setCars).catch(() => {});
  };
  useEffect(() => {
    load();
  }, []);

  const submitCar = async (targetActionId: string) => {
    const entry = responseMap[targetActionId];
    try {
      await apiFetch(`/supplier-portal/corrective-actions/${targetActionId}/submit`, {
        method: 'POST',
        body: { responseText: entry?.text || '', evidenceReference: entry?.ref || 'SOP-UPLOAD-2026' },
      });
      setMsg({ tone: 'success', text: 'Corrective action response submitted for Procurement review.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Submission failed.' });
    }
  };

  const visibleCars = actionId ? cars.filter((c) => c.action_id === actionId) : cars;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Corrective Actions"
        subtitle="Submit root-cause responses and supporting evidence for assigned findings."
        actions={
          actionId ? (
            <Link to="/supplier/corrective-actions" className="text-xs font-semibold text-[#3979C9] hover:underline">
              ← View All Corrective Actions
            </Link>
          ) : undefined
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="space-y-4">
        {visibleCars.map((c) => (
          <Card key={c.action_id} title={`${c.action_number} — ${c.title}`} subtitle={`Due ${c.due_date} · Assessment ${c.assessment_number}`} action={<StatusBadge status={c.status} />}>
            <p className="text-xs text-[#475569] mb-4">{c.description}</p>
            {['OPEN', 'ASSIGNED', 'REJECTED'].includes(c.status) ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <input
                  type="text"
                  placeholder="Corrective action summary"
                  value={responseMap[c.action_id]?.text || ''}
                  onChange={(e) => setResponseMap({ ...responseMap, [c.action_id]: { text: e.target.value, ref: responseMap[c.action_id]?.ref || '' } })}
                  className="px-3 py-2 border border-[#CBD5E1] rounded-lg md:col-span-2"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Evidence ref"
                    value={responseMap[c.action_id]?.ref || ''}
                    onChange={(e) => setResponseMap({ ...responseMap, [c.action_id]: { text: responseMap[c.action_id]?.text || '', ref: e.target.value } })}
                    className="px-3 py-2 border border-[#CBD5E1] rounded-lg flex-1 font-mono"
                  />
                  <Button size="sm" variant="primary" onClick={() => submitCar(c.action_id)}>
                    <ClipboardList className="w-3.5 h-3.5" /> Submit
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#334155] bg-[#F8FAFC] p-3 rounded-lg border border-[#E2E8F0]">
                <strong>Submitted Response:</strong> {c.supplier_response} ({c.evidence_reference})
              </div>
            )}
            <div className="mt-3">
              <AttachmentsPanel
                entityType="CORRECTIVE_ACTION"
                entityId={c.action_id}
                canUpload={true}
                compact={true}
                title="Evidence Attachments"
              />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function SupplierProfilePage() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    apiFetch('/supplier-portal/dashboard').then(setData).catch(() => {});
  }, []);
  if (!data) return <LoadingState />;
  const s = data.supplier;
  return (
    <div className="space-y-6">
      <PageHeader title="Supplier Profile" subtitle={`Account profile for ${s.supplier_name}`} />
      <Card title={s.supplier_name}>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div><dt className="text-[#64748B]">Supplier Code</dt><dd className="font-mono font-bold mt-0.5">{s.supplier_code}</dd></div>
          <div><dt className="text-[#64748B]">Category</dt><dd className="font-medium mt-0.5">{s.category}</dd></div>
          <div><dt className="text-[#64748B]">Region</dt><dd className="font-medium mt-0.5">{s.region_name}</dd></div>
          <div><dt className="text-[#64748B]">Contact</dt><dd className="font-medium mt-0.5">{s.contact_name} ({s.contact_email})</dd></div>
        </dl>
        <div className="mt-4 pt-4 border-t border-[#EEF2F6] flex items-center gap-2 text-xs text-[#475569]">
          <ShieldAlert className="w-4 h-4 text-[#3979C9]" />
          <span>Your portal access is isolated to your assigned orders and corrective actions.</span>
        </div>
      </Card>

      <Card title="Account Security & Active Sessions" subtitle="Manage your display name, password, and active sessions.">
        <AccountSecurityPanel />
      </Card>
    </div>
  );
}
