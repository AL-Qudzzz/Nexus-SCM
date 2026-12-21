import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, LogOut, PackageCheck } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken, formatNumber } from '../lib/format.ts';
import { Link, useRouter } from '../lib/router.tsx';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  InfoTooltip,
  KpiCard,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { AccountSecurityPanel, AttachmentsPanel } from '../components/ui/EntityExtensions.tsx';

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function SupplierPortalShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { pathname, navigate } = useRouter();

  const navItems = [
    { to: '/supplier/dashboard', label: 'Dasbor', active: pathname === '/supplier/dashboard' },
    { to: '/supplier/purchase-orders', label: 'Pesanan Pembelian', active: pathname.startsWith('/supplier/purchase-orders') },
    { to: '/supplier/corrective-actions', label: 'Tindakan Perbaikan', active: pathname.startsWith('/supplier/corrective-actions') },
    { to: '/supplier/profile', label: 'Profil Pemasok', active: pathname === '/supplier/profile' },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7FC] flex flex-col">
      <header className="bg-white border-b border-[#E2E8F0]">
        <div className="h-16 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <Link to="/supplier/dashboard" className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <div className="w-8 h-8 rounded-lg bg-[#1E4D8C] text-white flex items-center justify-center font-bold text-xs font-display">
                sn
              </div>
              <span className="font-display font-bold text-[15px] tracking-[-0.02em] text-[#0F172A]">
                scmnexus. <span className="font-medium text-[#64748B]">· Portal Pemasok</span>
              </span>
            </Link>
            <nav className="hidden md:flex items-center gap-5 text-xs font-medium text-[#475569]">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`whitespace-nowrap ${item.active ? 'text-[#1E4D8C] font-semibold' : 'hover:text-[#0F172A]'}`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-[#64748B] hidden sm:inline">{user?.displayName}</span>
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                await logout();
                navigate('/login');
              }}
            >
              <LogOut className="w-3.5 h-3.5" /> Keluar
            </Button>
          </div>
        </div>
        <nav className="md:hidden px-4 pb-2.5 flex items-center gap-2 overflow-x-auto text-xs">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`px-2.5 py-1 rounded-md whitespace-nowrap font-medium ${
                item.active ? 'bg-[#1E4D8C] text-white' : 'bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0]'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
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

  const openCars = (data.correctiveActions || []).filter((c: any) => !['CLOSED', 'VERIFIED'].includes(c.status)).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={data.supplier.supplier_name}
        subtitle={`${data.supplier.supplier_code} · ${data.supplier.category}`}
        help="Portal ini terisolasi khusus untuk pesanan pembelian (PO), konfirmasi kedatangan, dan tindakan perbaikan (CAR) yang ditujukan ke akun pemasok Anda."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#E2E8F0] [&>*]:rounded-none [&>*]:border-0">
        <KpiCard
          label="Pesanan Pembelian (PO)"
          value={formatNumber(data.purchaseOrders.length)}
          meta="Ditugaskan ke pemasok"
          tone="blue"
        />
        <KpiCard
          label="Tindakan Perbaikan Terbuka"
          value={formatNumber(openCars)}
          meta="Menunggu tanggapan atau verifikasi"
          tone={openCars > 0 ? 'amber' : 'emerald'}
        />
        <KpiCard
          label="Komponen Terkualifikasi"
          value={formatNumber((data.supplier.parts || []).length)}
          meta="Kesepakatan lead time aktif"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card
          title="Pesanan Pembelian Terbaru"
          action={
            <Link to="/supplier/purchase-orders" className="text-xs text-[#3270BC] font-semibold hover:underline">
              Lihat semua
            </Link>
          }
        >
          {(data.purchaseOrders || []).length === 0 ? (
            <EmptyState title="Belum ada pesanan pembelian" description="PO yang dikirim oleh tim pengadaan akan tampil di sini." />
          ) : (
            <div className="divide-y divide-[#EEF2F6]">
              {data.purchaseOrders.map((po: any) => (
                <div key={po.po_id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <Link to={`/supplier/purchase-orders/${po.po_id}`} className="font-mono font-bold text-[#3270BC] hover:underline">
                      {po.po_number}
                    </Link>
                    <div className="text-[#64748B] mt-0.5 font-mono tabular-nums">
                      Target tiba {po.expected_delivery_date} · Gudang {po.warehouse_code}
                    </div>
                  </div>
                  <StatusBadge status={po.status} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          title="Tindakan Perbaikan (CAR)"
          action={
            <Link to="/supplier/corrective-actions" className="text-xs text-[#3270BC] font-semibold hover:underline">
              Lihat semua
            </Link>
          }
        >
          {(data.correctiveActions || []).length === 0 ? (
            <EmptyState title="Tidak ada tindakan perbaikan" description="Temuan audit atau permintaan perbaikan aktif akan tampil di sini." />
          ) : (
            <div className="divide-y divide-[#EEF2F6]">
              {data.correctiveActions.map((c: any) => (
                <div key={c.action_id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <Link to={`/supplier/corrective-actions/${c.action_id}`} className="font-mono font-bold text-[#3270BC] hover:underline">
                      {c.action_number}
                    </Link>
                    <div className="text-[#475569] mt-0.5">{c.title}</div>
                  </div>
                  <StatusBadge status={c.status} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

export function SupplierPurchaseOrdersPage({ poId }: { poId?: string }) {
  const [orders, setOrders] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [confForm, setConfForm] = useState({
    poLineId: '',
    confirmationType: 'FULL',
    confirmedQty: 0,
    etaDate: addDaysIso(7),
    exceptionNote: '',
  });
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
                etaDate: po.expected_delivery_date || prev.etaDate || addDaysIso(7),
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
        body: {
          ...confForm,
          confirmedQty: Number(confForm.confirmedQty),
        },
      });
      setSelected(updated);
      setConfForm((prev) => ({ ...prev, exceptionNote: '' }));
      setMsg({
        tone: 'success',
        text: 'Konfirmasi pengiriman berhasil dikirim ke tim pengadaan dan gudang.',
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengirim konfirmasi pengiriman.' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pesanan Pembelian"
        help="Hanya PO yang diterbitkan untuk akun pemasok Anda yang tampil di sini. Konfirmasi pengiriman memperbarui estimasi kedatangan (ETA), sedangkan penambahan stok fisik tetap dicatat oleh gudang melalui GRN."
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {selected && (
        <Card
          title={`Konfirmasi PO · ${selected.po_number}`}
          subtitle={`Tujuan: ${selected.warehouse_name} (${selected.warehouse_code})`}
          action={<StatusBadge status={selected.status} />}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2 text-xs">
              <div className="font-semibold text-[#0F172A]">Daftar Baris Pesanan</div>
              {(selected.lines || []).map((l: any) => (
                <div key={l.po_line_id} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="font-mono font-bold text-[#0F172A]">
                    {l.part_code} · {l.part_name}
                  </div>
                  <div className="font-mono tabular-nums text-[#475569] mt-1">
                    Dipesan: {formatNumber(l.ordered_qty)} · Dikonfirmasi: {formatNumber(l.confirmed_qty)} · Diterima: {formatNumber(l.received_qty)}
                  </div>
                </div>
              ))}
              {(selected.confirmations || []).length > 0 && (
                <div className="pt-2">
                  <div className="font-semibold text-[#0F172A] mb-1">Riwayat Konfirmasi</div>
                  {selected.confirmations.map((c: any) => (
                    <div key={c.confirmation_id} className="p-2.5 bg-white border border-[#E2E8F0] rounded-lg text-xs mb-1.5">
                      <span className="font-medium text-[#0F172A]">{formatDomainToken(c.confirmation_type)}</span>
                      <span className="text-[#475569] font-mono tabular-nums">
                        {' '}· Jumlah {formatNumber(c.confirmed_qty)} · ETA {c.eta_date} ({c.submitted_at?.slice(0, 10)})
                      </span>
                      {c.exception_note && <div className="text-[#B45309] mt-0.5">{c.exception_note}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleConfirm} className="space-y-3 text-xs bg-[#F8FAFC] p-4 rounded-xl border border-[#E2E8F0]">
              <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
                <PackageCheck className="w-4 h-4 text-[#3270BC]" />
                <span>Kirim Konfirmasi Kedatangan</span>
                <InfoTooltip
                  title="Aturan Konfirmasi Pemasok"
                  content="Konfirmasi penuh/sebagian memperbarui pasokan masuk pada MRP. Jika memilih Pengecualian, catatan kendala wajib diisi."
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Baris PO</label>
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
                      {l.part_code} · {l.part_name} (Dipesan {formatNumber(l.ordered_qty)}, Diterima {formatNumber(l.received_qty)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Jenis Konfirmasi</label>
                  <select
                    value={confForm.confirmationType}
                    onChange={(e) => setConfForm({ ...confForm, confirmationType: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="FULL">Pengiriman penuh</option>
                    <option value="PARTIAL">Pengiriman sebagian</option>
                    <option value="EXCEPTION">Pengecualian / kendala</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Jumlah Dikonfirmasi</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={confForm.confirmedQty}
                    onChange={(e) => setConfForm({ ...confForm, confirmedQty: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Tanggal Estimasi Tiba (ETA)</label>
                <input
                  type="date"
                  required
                  value={confForm.etaDate}
                  onChange={(e) => setConfForm({ ...confForm, etaDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">
                  Catatan {confForm.confirmationType === 'EXCEPTION' ? '(Wajib untuk pengecualian)' : '(Opsional)'}
                </label>
                <input
                  type="text"
                  required={confForm.confirmationType === 'EXCEPTION'}
                  placeholder="Contoh: Pengiriman bertahap atau kendala kapasitas"
                  value={confForm.exceptionNote}
                  onChange={(e) => setConfForm({ ...confForm, exceptionNote: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                />
              </div>
              <Button type="submit" variant="primary" className="w-full">
                <CheckCircle2 className="w-3.5 h-3.5" /> Kirim Konfirmasi
              </Button>
            </form>
          </div>
          <div className="mt-5">
            <AttachmentsPanel
              entityType="PURCHASE_ORDER"
              entityId={selected.po_id}
              canUpload={true}
              title="Dokumen Pengiriman & Packing List"
            />
          </div>
        </Card>
      )}

      <Card title="Daftar Pesanan Pembelian">
        {orders.length === 0 ? (
          <EmptyState title="Belum ada pesanan pembelian" description="PO aktif untuk pemasok Anda akan muncul di tabel ini." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Nomor PO</th>
                  <th className="py-2.5 px-3 font-semibold">Gudang Tujuan</th>
                  <th className="py-2.5 px-3 font-semibold">Target Tiba</th>
                  <th className="py-2.5 px-3 font-semibold">Komponen</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {orders.map((po) => (
                  <tr key={po.po_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{po.po_number}</td>
                    <td className="py-2.5 px-3">{po.warehouse_name}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">{po.expected_delivery_date}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">
                      {(po.lines || []).map((l: any) => `${l.part_code} (${formatNumber(l.ordered_qty)})`).join(', ')}
                    </td>
                    <td className="py-2.5 px-3"><StatusBadge status={po.status} /></td>
                    <td className="py-2.5 px-3 text-right">
                      <Link to={`/supplier/purchase-orders/${po.po_id}`} className="text-[#3270BC] font-semibold hover:underline">
                        Konfirmasi / Detail
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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

  const submitCar = async (e: React.FormEvent, targetActionId: string) => {
    e.preventDefault();
    const entry = responseMap[targetActionId];
    setMsg(null);
    try {
      await apiFetch(`/supplier-portal/corrective-actions/${targetActionId}/submit`, {
        method: 'POST',
        body: {
          responseText: entry?.text?.trim() || '',
          evidenceReference: entry?.ref?.trim() || '',
        },
      });
      setMsg({ tone: 'success', text: 'Tanggapan tindakan perbaikan dikirim untuk ditinjau tim pengadaan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengirim tanggapan.' });
    }
  };

  const visibleCars = actionId ? cars.filter((c) => c.action_id === actionId) : cars;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tindakan Perbaikan (CAR)"
        help="Sampaikan analisis akar masalah, langkah perbaikan, dan referensi bukti untuk setiap temuan yang ditugaskan. Anda juga dapat mengunggah lampiran dokumen pendukung."
        actions={
          actionId ? (
            <Link to="/supplier/corrective-actions" className="text-xs font-semibold text-[#3270BC] hover:underline">
              ← Semua Tindakan Perbaikan
            </Link>
          ) : undefined
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {visibleCars.length === 0 ? (
        <EmptyState title="Tidak ada tindakan perbaikan" description="Belum ada permintaan tindakan perbaikan yang ditugaskan." />
      ) : (
        <div className="space-y-4">
          {visibleCars.map((c) => (
            <Card
              key={c.action_id}
              title={`${c.action_number} · ${c.title}`}
              subtitle={`Tenggat ${c.due_date} · Penilaian ${c.assessment_number}`}
              action={<StatusBadge status={c.status} />}
            >
              <p className="text-xs text-[#475569] mb-4">{c.description}</p>
              {['OPEN', 'ASSIGNED', 'REJECTED'].includes(c.status) ? (
                <form onSubmit={(e) => submitCar(e, c.action_id)} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <input
                    type="text"
                    required
                    placeholder="Ringkasan tindakan perbaikan & akar masalah"
                    value={responseMap[c.action_id]?.text || ''}
                    onChange={(e) =>
                      setResponseMap({
                        ...responseMap,
                        [c.action_id]: { text: e.target.value, ref: responseMap[c.action_id]?.ref || '' },
                      })
                    }
                    className="px-3 py-2 border border-[#CBD5E1] rounded-lg md:col-span-2"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Referensi bukti (mis. DOC-CAR-01)"
                      value={responseMap[c.action_id]?.ref || ''}
                      onChange={(e) =>
                        setResponseMap({
                          ...responseMap,
                          [c.action_id]: { text: responseMap[c.action_id]?.text || '', ref: e.target.value },
                        })
                      }
                      className="px-3 py-2 border border-[#CBD5E1] rounded-lg flex-1 font-mono"
                    />
                    <Button type="submit" size="sm" variant="primary">
                      <ClipboardList className="w-3.5 h-3.5" /> Kirim
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="text-xs text-[#334155] bg-[#F8FAFC] p-3 rounded-lg border border-[#E2E8F0]">
                  <strong>Tanggapan Terkirim:</strong> {c.supplier_response}
                  {c.evidence_reference ? ` (${c.evidence_reference})` : ''}
                </div>
              )}
              <div className="mt-3">
                <AttachmentsPanel
                  entityType="CORRECTIVE_ACTION"
                  entityId={c.action_id}
                  canUpload={true}
                  compact={true}
                  title="Lampiran Bukti"
                />
              </div>
            </Card>
          ))}
        </div>
      )}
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
      <PageHeader
        title="Profil Pemasok"
        subtitle={s.supplier_code}
        help="Akses portal pemasok dibatasi secara ketat pada PO, konfirmasi pengiriman, dan CAR milik akun pemasok Anda."
      />
      <Card
        title={s.supplier_name}
        help="Data profil pemasok dikelola oleh tim pengadaan. Hubungi pengelola SCM untuk pembaruan data perusahaan."
      >
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <dt className="text-[#64748B]">Kode Pemasok</dt>
            <dd className="font-mono font-bold mt-0.5 text-[#0F172A]">{s.supplier_code}</dd>
          </div>
          <div>
            <dt className="text-[#64748B]">Kategori</dt>
            <dd className="font-medium mt-0.5 text-[#0F172A]">{s.category}</dd>
          </div>
          <div>
            <dt className="text-[#64748B]">Wilayah</dt>
            <dd className="font-medium mt-0.5 text-[#0F172A]">{s.region_name}</dd>
          </div>
          <div>
            <dt className="text-[#64748B]">Kontak Utama</dt>
            <dd className="font-medium mt-0.5 text-[#0F172A]">
              {s.contact_name} ({s.contact_email})
            </dd>
          </div>
        </dl>
      </Card>

      <Card
        title="Keamanan Akun & Sesi Aktif"
        help="Ubah nama tampilan, perbarui kata sandi, atau cabut sesi login yang tidak lagi digunakan."
      >
        <AccountSecurityPanel />
      </Card>
    </div>
  );
}
