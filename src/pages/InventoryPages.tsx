import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  MinusCircle,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken, formatNumber } from '../lib/format.ts';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { ConfirmModal } from '../components/ui/EntityExtensions.tsx';

function buildItemCodeMap(master: any, balances?: any[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of master?.parts || []) {
    map.set(p.part_id, `${p.part_code}${p.part_name ? ` · ${p.part_name}` : ''}`);
  }
  for (const m of master?.models || []) {
    map.set(m.model_id, `${m.model_code}${m.model_name ? ` · ${m.model_name}` : ''}`);
  }
  for (const b of balances || []) {
    if (!map.has(b.item_id) && b.item_code) {
      map.set(b.item_id, `${b.item_code}${b.item_name ? ` · ${b.item_name}` : ''}`);
    }
  }
  return map;
}

export function InventoryBalancesAndLedgerPage({
  initialSection = 'overview',
}: {
  initialSection?: 'overview' | 'warehouses' | 'balances' | 'ledger' | 'stock-policies' | 'alerts';
}) {
  const { hasPermission } = useAuth();
  const [section, setSection] = useState<'overview' | 'warehouses' | 'balances' | 'ledger' | 'stock-policies' | 'alerts'>(initialSection);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [balances, setBalances] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any>(null);
  const [polData, setPolData] = useState<any>(null);
  const [master, setMaster] = useState<any>(null);
  const [adjModal, setAdjModal] = useState(false);
  const [issueModal, setIssueModal] = useState(false);
  const [policyModal, setPolicyModal] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<any>(null);
  const [reverseReason, setReverseReason] = useState('');

  const [adjForm, setAdjForm] = useState({ warehouseId: '', itemType: 'PART', itemId: '', qtyDelta: 5, reason: '' });
  const [issueForm, setIssueForm] = useState({
    purpose: 'SCRAP',
    warehouseId: '',
    itemType: 'PART',
    itemId: '',
    issuedQty: 1,
    notes: '',
  });
  const [policyForm, setPolicyForm] = useState({
    warehouseId: '',
    itemType: 'PART',
    itemId: '',
    safetyStock: 20,
    leadTimeDays: 10,
    avgDailyDemand: 5,
    demandSourceNote: 'Kebijakan ambang stok operasional',
  });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const load = () => {
    apiFetch<any[]>('/inventory/warehouses').then(setWarehouses).catch(() => {});
    apiFetch<any[]>('/inventory/balances').then(setBalances).catch(() => {});
    apiFetch('/inventory/ledger').then(setLedger).catch(() => {});
    apiFetch('/inventory/policies-alerts').then(setPolData).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  // Sync dynamic defaults from balances & master data
  useEffect(() => {
    const firstBal = balances[0];
    if (firstBal) {
      setAdjForm((prev) => {
        const exists = balances.some(
          (b) => b.warehouse_id === prev.warehouseId && b.item_type === prev.itemType && b.item_id === prev.itemId
        );
        if (exists) return prev;
        return { ...prev, warehouseId: firstBal.warehouse_id, itemType: firstBal.item_type, itemId: firstBal.item_id };
      });
      setIssueForm((prev) => {
        const exists = balances.some(
          (b) => b.warehouse_id === prev.warehouseId && b.item_type === prev.itemType && b.item_id === prev.itemId
        );
        if (exists) return prev;
        return { ...prev, warehouseId: firstBal.warehouse_id, itemType: firstBal.item_type, itemId: firstBal.item_id };
      });
    }
  }, [balances]);

  useEffect(() => {
    const firstWh = master?.warehouses?.[0]?.warehouse_id || warehouses[0]?.warehouse_id || '';
    const firstPart = master?.parts?.[0]?.part_id || '';
    const firstModel = master?.models?.[0]?.model_id || '';
    if (!firstWh && !firstPart && !firstModel) return;
    setPolicyForm((prev) => {
      const whValid = (master?.warehouses || []).some((w: any) => w.warehouse_id === prev.warehouseId);
      const itemValid =
        prev.itemType === 'PART'
          ? (master?.parts || []).some((p: any) => p.part_id === prev.itemId)
          : (master?.models || []).some((m: any) => m.model_id === prev.itemId);
      if (whValid && itemValid) return prev;
      return {
        ...prev,
        warehouseId: whValid ? prev.warehouseId : firstWh,
        itemType: itemValid ? prev.itemType : firstPart ? 'PART' : 'FINISHED_GOOD',
        itemId: itemValid ? prev.itemId : firstPart || firstModel,
      };
    });
  }, [master, warehouses]);

  const itemCodeMap = useMemo(() => buildItemCodeMap(master, balances), [master, balances]);

  const handleRequestAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/inventory/adjustments', {
        method: 'POST',
        body: { ...adjForm, qtyDelta: Number(adjForm.qtyDelta) },
      });
      setAdjModal(false);
      setAdjForm((prev) => ({ ...prev, reason: '' }));
      setMsg({ tone: 'success', text: 'Permintaan penyesuaian stok dikirim ke antrean Persetujuan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengajukan penyesuaian stok.' });
    }
  };

  const handleGoodsIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiFetch<any>('/inventory/goods-issues', {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-gi-${Date.now()}` },
        body: { ...issueForm, issuedQty: Number(issueForm.issuedQty) },
      });
      setIssueModal(false);
      setIssueForm((prev) => ({ ...prev, notes: '' }));
      setMsg({ tone: 'success', text: `Pengeluaran barang ${res.issue_number || res.gi_number} berhasil dibukukan.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membukukan pengeluaran barang.' });
    }
  };

  const handleUpsertPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/inventory/policies', {
        method: 'POST',
        body: {
          ...policyForm,
          safetyStock: Number(policyForm.safetyStock),
          leadTimeDays: Number(policyForm.leadTimeDays),
          avgDailyDemand: Number(policyForm.avgDailyDemand),
        },
      });
      setPolicyModal(false);
      setMsg({ tone: 'success', text: 'Kebijakan ROP disimpan dan peringatan stok disinkronkan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menyimpan kebijakan stok.' });
    }
  };

  const handleRecalculateAlerts = async () => {
    setMsg(null);
    try {
      const res = await apiFetch<any>('/inventory/alerts/recalculate', { method: 'POST' });
      setMsg({ tone: 'success', text: `${formatNumber(res.evaluated)} kebijakan stok aktif berhasil dievaluasi.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengevaluasi ulang peringatan stok.' });
    }
  };

  const handleReverseMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setMsg(null);
    try {
      await apiFetch(`/inventory/movements/${reverseTarget.movement_id}/reverse`, {
        method: 'POST',
        body: { reason: reverseReason },
      });
      setReverseTarget(null);
      setReverseReason('');
      setMsg({ tone: 'success', text: `Jurnal balik untuk ${reverseTarget.movement_number} berhasil dibukukan.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat jurnal balik.' });
    }
  };

  const handleAckAlert = async (alertId: string) => {
    setMsg(null);
    try {
      await apiFetch(`/inventory/alerts/${alertId}/acknowledge`, { method: 'POST' });
      setMsg({ tone: 'success', text: 'Peringatan stok ditandai diakui.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengonfirmasi peringatan.' });
    }
  };

  if (!ledger) return <LoadingState />;

  const activeAlerts = (polData?.alerts || []).filter((a: any) => a.status !== 'RESOLVED');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Saldo Persediaan & Buku Besar Stok"
        help="Stok Tersedia = Stok Fisik − Direservasi − Karantina − Diblokir. Setiap pergerakan fisik mencatat entri permanen di buku besar (append-only); koreksi dilakukan melalui jurnal balik atau penyesuaian disetujui."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold mr-2 ${
                ledger.reconciliation.isReconciled ? 'text-[#15803D]' : 'text-[#B91C1C]'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              {ledger.reconciliation.isReconciled
                ? `Terekonsiliasi · ${formatNumber(ledger.reconciliation.checkedCount)} SKU cocok`
                : `${formatNumber(ledger.reconciliation.discrepancies.length)} selisih ditemukan`}
            </span>
            {hasPermission('inventory.write') && (
              <>
                <Button size="sm" variant="secondary" onClick={handleRecalculateAlerts}>
                  <RefreshCw className="w-3.5 h-3.5" /> Hitung Peringatan
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setPolicyModal(true)}>
                  <Sliders className="w-3.5 h-3.5" /> Kebijakan ROP
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setIssueModal(true)}>
                  <MinusCircle className="w-3.5 h-3.5" /> Pengeluaran Barang
                </Button>
                <Button size="sm" variant="primary" onClick={() => setAdjModal(true)}>
                  <Plus className="w-3.5 h-3.5" /> Penyesuaian
                </Button>
              </>
            )}
          </div>
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'overview', label: 'Semua Persediaan' },
          { key: 'warehouses', label: 'Gudang' },
          { key: 'balances', label: 'Saldo Stok' },
          { key: 'ledger', label: 'Buku Besar' },
          { key: 'stock-policies', label: 'Kebijakan Stok' },
          { key: 'alerts', label: 'Peringatan Stok' },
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

      {(section === 'warehouses' || section === 'overview') && warehouses.length > 0 && (
        <Card title="Daftar Gudang" provenance="SYNTHETIC">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            {warehouses.map((w) => (
              <div key={w.warehouse_id} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#1E4D8C]">{w.warehouse_code}</span>
                  <StatusBadge status={w.status || 'ACTIVE'} />
                </div>
                <div className="font-medium text-[#0F172A]">{w.warehouse_name}</div>
                <div className="text-[11px] text-[#64748B]">
                  {formatDomainToken(w.warehouse_type)} · {w.region_name || w.region_id}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'alerts') && (
        <Card
          title="Peringatan Ambang Stok Aktif"
          help="Peringatan Kritis muncul jika stok tersedia < Safety Stock; peringatan Stok Rendah muncul jika stok tersedia < Reorder Point (ROP)."
          provenance="SYNTHETIC"
        >
          {activeAlerts.length === 0 ? (
            <EmptyState title="Tidak ada peringatan stok aktif" description="Seluruh saldo stok saat ini berada di atas ambang pemesanan ulang." />
          ) : (
            <div className="divide-y divide-[#EEF2F6]">
              {activeAlerts.map((a: any) => (
                <div key={a.alert_id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-mono font-bold text-[#0F172A]">{a.item_code}</span> di{' '}
                    <span className="font-mono">{a.warehouse_code}</span>
                    <span className="ml-2 text-[#475569]">
                      Tersedia: <strong className="tabular-nums">{formatNumber(a.available_qty)}</strong> · Ambang:{' '}
                      <span className="tabular-nums">{formatNumber(a.threshold_qty)}</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={a.severity} />
                    <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                    <StatusBadge status={a.status} />
                    {hasPermission('inventory.write') && a.status === 'OPEN' && (
                      <Button size="sm" variant="secondary" onClick={() => handleAckAlert(a.alert_id)}>
                        Akui
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {(section === 'overview' || section === 'balances') && (
        <Card title="Saldo Stok per Gudang">
          {balances.length === 0 ? (
            <EmptyState title="Belum ada saldo persediaan" description="Saldo stok akan terbentuk otomatis saat GRN atau transfer diterima." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Gudang</th>
                    <th className="py-2.5 px-3 font-semibold">Item</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Fisik</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Direservasi</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Tersedia</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Dalam Transit</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Hari Pasokan</th>
                    <th className="py-2.5 px-3 font-semibold">Kesehatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {balances.map((b) => (
                    <tr key={b.balance_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono">{b.warehouse_code}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-bold text-[#0F172A]">{b.item_code}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {b.item_name} · {formatDomainToken(b.item_type)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{formatNumber(b.on_hand)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(b.reserved)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#1E4D8C]">{formatNumber(b.available)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(b.in_transit)}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {b.days_of_supply !== null ? `${b.days_of_supply} hr` : '-'}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={b.health_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {(section === 'overview' || section === 'stock-policies') && (
        <Card
          title="Kebijakan Reorder Point (ROP) & Safety Stock"
          help="Rumus ROP = (Rata-rata Permintaan Harian × Lead Time) + Safety Stock. Perubahan kebijakan otomatis mengevaluasi ulang peringatan stok."
          provenance="SYNTHETIC"
        >
          {(polData?.policies || []).length === 0 ? (
            <EmptyState title="Belum ada kebijakan stok" description="Tambahkan kebijakan ROP untuk memantau batas aman persediaan." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Gudang</th>
                    <th className="py-2 px-3 font-semibold">Item</th>
                    <th className="py-2 px-3 font-semibold text-right">Safety Stock</th>
                    <th className="py-2 px-3 font-semibold text-right">Lead Time</th>
                    <th className="py-2 px-3 font-semibold text-right">Permintaan/Hari</th>
                    <th className="py-2 px-3 font-semibold text-right">Reorder Point</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {polData.policies.map((p: any) => (
                    <tr key={p.policy_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2 px-3 font-mono">{p.warehouse_code}</td>
                      <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">
                        {p.item_code || itemCodeMap.get(p.item_id) || p.item_id}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(p.safety_stock)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(p.lead_time_days)} hr</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{formatNumber(p.avg_daily_demand)}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-[#1E4D8C]">{formatNumber(p.reorder_point)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {(section === 'overview' || section === 'ledger') && (polData?.adjustments || []).length > 0 && (
        <Card
          title="Riwayat Penyesuaian Stok"
          help="Penyesuaian stok diajukan untuk persetujuan sebelum mengubah saldo fisik dan mencatat jurnal di buku besar."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2 px-3 font-semibold">Nomor</th>
                  <th className="py-2 px-3 font-semibold">Gudang & Item</th>
                  <th className="py-2 px-3 font-semibold text-right">Selisih</th>
                  <th className="py-2 px-3 font-semibold">Alasan</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {polData.adjustments.slice(0, 10).map((adj: any) => (
                  <tr key={adj.adjustment_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2 px-3 font-mono font-semibold text-[#0F172A]">{adj.adjustment_number}</td>
                    <td className="py-2 px-3 font-mono">
                      {adj.warehouse_code} · {itemCodeMap.get(adj.item_id) || adj.item_id}
                    </td>
                    <td
                      className={`py-2 px-3 text-right font-mono tabular-nums font-bold ${
                        adj.qty_delta >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {adj.qty_delta > 0 ? `+${formatNumber(adj.qty_delta)}` : formatNumber(adj.qty_delta)}
                    </td>
                    <td className="py-2 px-3 text-[#475569]">{adj.reason}</td>
                    <td className="py-2 px-3"><StatusBadge status={adj.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {(section === 'overview' || section === 'ledger') && (
        <Card
          title="Buku Besar Pergerakan Stok"
          help="Kronologi penerimaan (GRN), pengeluaran ke produksi, transfer antar gudang, penyesuaian, dan pengiriman. Entri yang telah dibukukan tidak dihapus melainkan dibalik dengan jurnal kompensasi."
        >
          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0] sticky top-0">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Nomor</th>
                  <th className="py-2.5 px-3 font-semibold">Jenis</th>
                  <th className="py-2.5 px-3 font-semibold">Lokasi & Item</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Perubahan</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Saldo Akhir</th>
                  <th className="py-2.5 px-3 font-semibold">Referensi</th>
                  <th className="py-2.5 px-3 font-semibold">Waktu</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {ledger.movements.map((m: any) => (
                  <tr key={m.movement_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#0F172A]">{m.movement_number}</td>
                    <td className="py-2.5 px-3 text-[#475569]">{formatDomainToken(m.movement_type)}</td>
                    <td className="py-2.5 px-3 font-mono">
                      {m.warehouse_code} · {itemCodeMap.get(m.item_id) || m.item_id}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-bold ${
                        m.qty_delta >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {m.qty_delta > 0 ? `+${formatNumber(m.qty_delta)}` : formatNumber(m.qty_delta)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNumber(m.balance_after)}</td>
                    <td className="py-2.5 px-3 font-mono text-[#475569]">{m.source_document_number}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-[#64748B]">
                      {m.occurred_at?.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {hasPermission('inventory.write') &&
                      !m.is_reversed &&
                      !m.reversal_of_movement_id &&
                      m.movement_type !== 'REVERSAL' &&
                      m.movement_type !== 'OPENING' ? (
                        <Button size="sm" variant="ghost" onClick={() => setReverseTarget(m)}>
                          <RotateCcw className="w-3 h-3" /> Balik
                        </Button>
                      ) : (
                        <span className="text-[11px] text-[#64748B]">{m.is_reversed ? 'Dibalik' : '-'}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={adjModal} title="Ajukan Penyesuaian Stok" onClose={() => setAdjModal(false)}>
        <form onSubmit={handleRequestAdjustment} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Saldo Target</label>
            <select
              required
              value={`${adjForm.warehouseId}|${adjForm.itemType}|${adjForm.itemId}`}
              onChange={(e) => {
                const [warehouseId, itemType, itemId] = e.target.value.split('|');
                setAdjForm({ ...adjForm, warehouseId, itemType, itemId });
              }}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              {balances.map((b) => (
                <option key={b.balance_id} value={`${b.warehouse_id}|${b.item_type}|${b.item_id}`}>
                  {b.warehouse_code} · {b.item_code} (Fisik: {formatNumber(b.on_hand)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Selisih Jumlah (+/-)</label>
            <input
              type="number"
              required
              value={adjForm.qtyDelta}
              onChange={(e) => setAdjForm({ ...adjForm, qtyDelta: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Alasan Audit / Stock Opname</label>
            <input
              type="text"
              required
              value={adjForm.reason}
              onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
              placeholder="Selisih hasil stock opname berkala"
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={!adjForm.warehouseId}>
            Ajukan ke Persetujuan
          </Button>
        </form>
      </Modal>

      <Modal open={issueModal} title="Catat Pengeluaran Barang" onClose={() => setIssueModal(false)}>
        <form onSubmit={handleGoodsIssue} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Tujuan Pengeluaran</label>
              <select
                value={issueForm.purpose}
                onChange={(e) => setIssueForm({ ...issueForm, purpose: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="SCRAP">Afval / Rusak</option>
                <option value="SAMPLE">Sampel Rekayasa</option>
                <option value="MAINTENANCE">Pemeliharaan</option>
                <option value="OTHER">Pengeluaran Operasional Lain</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Jumlah Dikeluarkan</label>
              <input
                type="number"
                min={1}
                required
                value={issueForm.issuedQty}
                onChange={(e) => setIssueForm({ ...issueForm, issuedQty: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Saldo Stok Sumber</label>
            <select
              required
              value={`${issueForm.warehouseId}|${issueForm.itemType}|${issueForm.itemId}`}
              onChange={(e) => {
                const [warehouseId, itemType, itemId] = e.target.value.split('|');
                setIssueForm({ ...issueForm, warehouseId, itemType, itemId });
              }}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
            >
              {balances.map((b) => (
                <option key={b.balance_id} value={`${b.warehouse_id}|${b.item_type}|${b.item_id}`}>
                  {b.warehouse_code} · {b.item_code} (Tersedia: {formatNumber(b.available)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Catatan</label>
            <input
              type="text"
              required
              value={issueForm.notes}
              onChange={(e) => setIssueForm({ ...issueForm, notes: e.target.value })}
              placeholder="Nomor referensi disposisi inspeksi"
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={!issueForm.warehouseId}>
            Bukukan Pengeluaran Barang
          </Button>
        </form>
      </Modal>

      <Modal open={policyModal} title="Atur Kebijakan Reorder Point (ROP)" onClose={() => setPolicyModal(false)}>
        <form onSubmit={handleUpsertPolicy} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Gudang</label>
              <select
                required
                value={policyForm.warehouseId}
                onChange={(e) => setPolicyForm({ ...policyForm, warehouseId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.warehouses || []).map((w: any) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    {w.warehouse_code} · {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Item</label>
              <select
                required
                value={`${policyForm.itemType}|${policyForm.itemId}`}
                onChange={(e) => {
                  const [itemType, itemId] = e.target.value.split('|');
                  setPolicyForm({ ...policyForm, itemType, itemId });
                }}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.parts || []).map((p: any) => (
                  <option key={p.part_id} value={`PART|${p.part_id}`}>
                    {p.part_code} (Komponen)
                  </option>
                ))}
                {(master?.models || []).map((m: any) => (
                  <option key={m.model_id} value={`FINISHED_GOOD|${m.model_id}`}>
                    {m.model_code} (Kendaraan Jadi)
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Safety Stock</label>
              <input
                type="number"
                min={0}
                required
                value={policyForm.safetyStock}
                onChange={(e) => setPolicyForm({ ...policyForm, safetyStock: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Lead Time (Hari)</label>
              <input
                type="number"
                min={0}
                required
                value={policyForm.leadTimeDays}
                onChange={(e) => setPolicyForm({ ...policyForm, leadTimeDays: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Permintaan/Hari</label>
              <input
                type="number"
                min={0}
                step="0.5"
                required
                value={policyForm.avgDailyDemand}
                onChange={(e) => setPolicyForm({ ...policyForm, avgDailyDemand: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={!policyForm.warehouseId || !policyForm.itemId}>
            Simpan Kebijakan ROP
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(reverseTarget)} title={`Jurnal Balik · ${reverseTarget?.movement_number || ''}`} onClose={() => setReverseTarget(null)}>
        <form onSubmit={handleReverseMovement} className="space-y-3 text-xs">
          <p className="text-[#475569]">
            Membukukan entri kompensasi untuk membalik {formatNumber(reverseTarget?.qty_delta)} unit di{' '}
            <span className="font-mono font-semibold">{reverseTarget?.warehouse_code}</span>.
          </p>
          <input
            type="text"
            required
            placeholder="Alasan jurnal balik"
            value={reverseReason}
            onChange={(e) => setReverseReason(e.target.value)}
            className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
          />
          <Button type="submit" variant="danger" className="w-full">Bukukan Jurnal Balik</Button>
        </form>
      </Modal>
    </div>
  );
}

export function GoodsReceiptsAndTransfersPage({
  initialSection = 'goods-receipts',
}: {
  initialSection?: 'goods-receipts' | 'transfers' | 'dealer-stock-swap';
}) {
  const { hasPermission } = useAuth();
  const [section, setSection] = useState<'all' | 'goods-receipts' | 'transfers' | 'dealer-stock-swap'>(
    initialSection === 'goods-receipts' ? 'all' : initialSection
  );
  const [grnData, setGrnData] = useState<any>(null);
  const [transfers, setTransfers] = useState<any[]>([]);
  const [swapRecs, setSwapRecs] = useState<any[]>([]);
  const [swaps, setSwaps] = useState<any[]>([]);
  const [master, setMaster] = useState<any>(null);
  const [trfModal, setTrfModal] = useState(false);
  const [swapModal, setSwapModal] = useState(false);
  const [receiveTarget, setReceiveTarget] = useState<any>(null);
  const [receiveForm, setReceiveForm] = useState({ receivedQty: 1, discrepancyNote: '' });
  const [rejectTrfTarget, setRejectTrfTarget] = useState<any>(null);
  const [rejectTrfComment, setRejectTrfComment] = useState('');
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    variant?: 'primary' | 'danger' | 'amber';
    onConfirm: () => void;
  } | null>(null);

  const [trfForm, setTrfForm] = useState<{
    originWarehouseId: string;
    destinationWarehouseId: string;
    itemType: 'PART' | 'FINISHED_GOOD';
    itemId: string;
    requestedQty: number;
    reason: string;
    submitImmediately: boolean;
  }>({
    originWarehouseId: '',
    destinationWarehouseId: '',
    itemType: 'PART',
    itemId: '',
    requestedQty: 5,
    reason: '',
    submitImmediately: true,
  });

  const [swapForm, setSwapForm] = useState({
    sourceDealerId: '',
    targetDealerId: '',
    modelId: '',
    requestedQty: 1,
    reason: '',
  });
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSection(initialSection === 'goods-receipts' ? 'all' : initialSection);
  }, [initialSection]);

  const load = () => {
    apiFetch('/inventory/goods-receipts').then(setGrnData).catch(() => {});
    apiFetch<any[]>('/inventory/transfers').then(setTransfers).catch(() => {});
    apiFetch<any[]>('/inventory/dealer-swaps/recommendations').then(setSwapRecs).catch(() => {});
    apiFetch<any[]>('/inventory/dealer-swaps').then(setSwaps).catch(() => {});
    apiFetch('/master-data').then(setMaster).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  // Sync dynamic defaults from master data
  useEffect(() => {
    if (!master) return;
    const whs = master.warehouses || [];
    const parts = master.parts || [];
    const models = master.models || [];
    // Swaps move stock between compound warehouses, so only dealers that have one qualify.
    const dealers = (master.dealers || []).filter((d: any) => d.warehouse_id && d.status === 'ACTIVE');

    setTrfForm((prev) => {
      const origValid = whs.some((w: any) => w.warehouse_id === prev.originWarehouseId);
      const nextOrig = origValid ? prev.originWarehouseId : whs[0]?.warehouse_id || '';
      const destValid =
        whs.some((w: any) => w.warehouse_id === prev.destinationWarehouseId) && prev.destinationWarehouseId !== nextOrig;
      const altDest = whs.find((w: any) => w.warehouse_id !== nextOrig)?.warehouse_id || whs[0]?.warehouse_id || '';
      const nextDest = destValid ? prev.destinationWarehouseId : altDest;
      const itemList = prev.itemType === 'PART' ? parts : models;
      const itemIdKey = prev.itemType === 'PART' ? 'part_id' : 'model_id';
      const itemValid = itemList.some((x: any) => x[itemIdKey] === prev.itemId);
      const nextItemId = itemValid ? prev.itemId : itemList[0]?.[itemIdKey] || '';
      if (nextOrig === prev.originWarehouseId && nextDest === prev.destinationWarehouseId && nextItemId === prev.itemId) {
        return prev;
      }
      return { ...prev, originWarehouseId: nextOrig, destinationWarehouseId: nextDest, itemId: nextItemId };
    });

    setSwapForm((prev) => {
      const srcValid = dealers.some((d: any) => d.dealer_id === prev.sourceDealerId);
      const nextSrc = srcValid ? prev.sourceDealerId : dealers[0]?.dealer_id || '';
      const dstValid =
        dealers.some((d: any) => d.dealer_id === prev.targetDealerId) && prev.targetDealerId !== nextSrc;
      const altDst = dealers.find((d: any) => d.dealer_id !== nextSrc)?.dealer_id || dealers[0]?.dealer_id || '';
      const nextDst = dstValid ? prev.targetDealerId : altDst;
      const modelValid = models.some((m: any) => m.model_id === prev.modelId);
      const nextModel = modelValid ? prev.modelId : models[0]?.model_id || '';
      if (nextSrc === prev.sourceDealerId && nextDst === prev.targetDealerId && nextModel === prev.modelId) {
        return prev;
      }
      return { ...prev, sourceDealerId: nextSrc, targetDealerId: nextDst, modelId: nextModel };
    });
  }, [master]);

  const itemCodeMap = useMemo(() => buildItemCodeMap(master), [master]);

  const handleTransferItemTypeChange = (nextType: 'PART' | 'FINISHED_GOOD') => {
    const firstItemId =
      nextType === 'PART'
        ? master?.parts?.[0]?.part_id || ''
        : master?.models?.[0]?.model_id || '';
    setTrfForm((prev) => ({ ...prev, itemType: nextType, itemId: firstItemId }));
  };

  const postPoGrn = async (po: any) => {
    setMsg(null);
    const remaining = po.ordered_qty - po.received_qty;
    try {
      const res = await apiFetch<any>('/inventory/goods-receipts', {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-po-grn-${po.po_line_id}-${Date.now()}` },
        body: {
          sourceType: 'SUPPLIER_PO',
          sourceId: po.po_id,
          poLineId: po.po_line_id,
          receivedQty: remaining,
          notes: 'Penerimaan fisik gudang (GRN PO)',
        },
      });
      setMsg({
        tone: 'success',
        text: `GRN ${res.grn_number} dibukukan untuk ${formatNumber(remaining)} unit ${po.part_code}.`,
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membukukan penerimaan barang.' });
    }
  };

  const postFgGrn = async (fg: any) => {
    setMsg(null);
    const remaining = fg.completed_qty - fg.received_qty;
    try {
      const res = await apiFetch<any>('/inventory/goods-receipts', {
        method: 'POST',
        headers: { 'Idempotency-Key': `ui-fg-grn-${fg.fg_receipt_ref_id}-${Date.now()}` },
        body: {
          sourceType: 'PRODUCTION_COMPLETION',
          sourceId: fg.fg_receipt_ref_id,
          receivedQty: remaining,
          notes: 'Check-in kendaraan jadi ke gudang',
        },
      });
      setMsg({
        tone: 'success',
        text: `GRN ${res.grn_number} dibukukan untuk ${formatNumber(remaining)} unit kendaraan jadi.`,
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mencatat check-in kendaraan.' });
    }
  };

  const createTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/inventory/transfers', {
        method: 'POST',
        body: {
          ...trfForm,
          requestedQty: Number(trfForm.requestedQty),
          reason: trfForm.reason.trim() || 'Penyeimbangan stok antar gudang',
        },
      });
      setTrfModal(false);
      setTrfForm((prev) => ({ ...prev, reason: '' }));
      setMsg({
        tone: 'success',
        text: trfForm.submitImmediately ? 'Transfer stok dibuat dan diajukan untuk persetujuan.' : 'Draf transfer stok disimpan.',
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat transfer stok.' });
    }
  };

  const transitionTransfer = async (transferId: string, action: string, comment?: string) => {
    setMsg(null);
    try {
      await apiFetch(`/inventory/transfers/${transferId}/transition`, {
        method: 'POST',
        body: { action, comment },
      });
      setMsg({ tone: 'success', text: `Transfer stok diperbarui (${formatDomainToken(action)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengubah status transfer.' });
    }
  };

  const handleConfirmRejectTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTrfTarget) return;
    await transitionTransfer(rejectTrfTarget.transfer_id, 'REJECT', rejectTrfComment.trim());
    setRejectTrfTarget(null);
    setRejectTrfComment('');
  };

  const handleDispatchTransfer = async (transferId: string) => {
    setMsg(null);
    try {
      await apiFetch(`/inventory/transfers/${transferId}/dispatch`, { method: 'POST' });
      setMsg({ tone: 'success', text: 'Transfer stok diberangkatkan (dalam perjalanan).' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memberangkatkan transfer.' });
    }
  };

  const handleReceiveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveTarget) return;
    setMsg(null);
    try {
      const res = await apiFetch<any>(`/inventory/transfers/${receiveTarget.transfer_id}/receive`, {
        method: 'POST',
        body: {
          receivedQty: Number(receiveForm.receivedQty),
          discrepancyNote: receiveForm.discrepancyNote.trim() || undefined,
        },
      });
      const shrink = Number(res?.shrinkage_qty ?? 0);
      setReceiveTarget(null);
      setReceiveForm({ receivedQty: 1, discrepancyNote: '' });
      setMsg({
        tone: 'success',
        text:
          shrink > 0
            ? `Transfer ${receiveTarget.transfer_number} diterima dengan selisih susut ${formatNumber(shrink)} unit tercatat di buku besar.`
            : `Transfer ${receiveTarget.transfer_number} berhasil diterima di gudang tujuan.`,
      });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal menerima transfer stok.' });
    }
  };

  const createDealerSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/inventory/dealer-swaps', {
        method: 'POST',
        body: {
          ...swapForm,
          requestedQty: Number(swapForm.requestedQty),
          reason: swapForm.reason.trim() || 'Penyeimbangan stok antar dealer',
          submitImmediately: true,
        },
      });
      setSwapModal(false);
      setSwapForm((prev) => ({ ...prev, reason: '' }));
      setMsg({ tone: 'success', text: 'Usulan pertukaran stok dealer diajukan ke antrean persetujuan.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal membuat pertukaran stok dealer.' });
    }
  };

  const transitionSwap = async (swapId: string, action: string) => {
    setMsg(null);
    try {
      await apiFetch(`/inventory/dealer-swaps/${swapId}/transition`, {
        method: 'POST',
        body: { action },
      });
      setMsg({ tone: 'success', text: `Pertukaran stok dealer diperbarui (${formatDomainToken(action)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengubah status pertukaran dealer.' });
    }
  };

  if (!grnData) return <LoadingState />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Penerimaan Barang (GRN), Transfer & Pertukaran Dealer"
        help="GRN adalah gerbang tunggal penambahan stok fisik untuk pengiriman pemasok maupun hasil produksi. Transfer dan pertukaran dealer melewati persetujuan serta mencatat pergerakan di buku besar."
        actions={
          hasPermission('inventory.write') && (
            <div className="flex items-center gap-2 flex-wrap">
              <Button variant="secondary" onClick={() => setSwapModal(true)}>
                <ArrowRightLeft className="w-4 h-4" /> Pertukaran Dealer
              </Button>
              <Button variant="primary" onClick={() => setTrfModal(true)}>
                <ArrowRightLeft className="w-4 h-4" /> Transfer Stok
              </Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: 'Semua Penerimaan & Mutasi' },
          { key: 'goods-receipts', label: 'Penerimaan (GRN)' },
          { key: 'transfers', label: 'Transfer Stok' },
          { key: 'dealer-stock-swap', label: 'Pertukaran Dealer' },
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

      {(section === 'all' || section === 'goods-receipts') && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card title="PO Pemasok Menunggu Penerimaan">
            <div className="space-y-2.5 text-xs">
              {grnData.pendingPoReceives.length === 0 ? (
                <EmptyState title="Semua PO telah diterima" description="Tidak ada pesanan pembelian terbuka yang menunggu GRN." />
              ) : (
                grnData.pendingPoReceives.map((po: any) => (
                  <div key={po.po_line_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-3">
                    <div>
                      <div className="font-mono font-bold text-[#0F172A]">
                        {po.po_number} · {po.part_code}
                      </div>
                      <div className="text-[#475569] mt-0.5 tabular-nums">
                        {po.supplier_name} · Dipesan {formatNumber(po.ordered_qty)} · Dikonfirmasi {formatNumber(po.confirmed_qty)} · Diterima {formatNumber(po.received_qty)}
                      </div>
                    </div>
                    {hasPermission('inventory.write') && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() =>
                          setConfirmAction({
                            title: `Bukukan GRN · ${po.po_number}`,
                            message: `Bukukan penerimaan ${formatNumber(po.ordered_qty - po.received_qty)} unit ${po.part_code} ke stok gudang?`,
                            confirmLabel: 'Bukukan GRN',
                            variant: 'primary',
                            onConfirm: () => postPoGrn(po),
                          })
                        }
                      >
                        <PackageCheck className="w-3.5 h-3.5" /> Terima ({formatNumber(po.ordered_qty - po.received_qty)})
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card title="Kendaraan Selesai Produksi Menunggu Check-In">
            <div className="space-y-2.5 text-xs">
              {grnData.pendingFgReceipts.length === 0 ? (
                <EmptyState title="Tidak ada antrean check-in" description="Kendaraan selesai dari lantai produksi akan muncul di sini." />
              ) : (
                grnData.pendingFgReceipts.map((fg: any) => (
                  <div key={fg.fg_receipt_ref_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-3">
                    <div>
                      <div className="font-mono font-bold text-[#0F172A]">
                        {fg.reference_number} · {fg.model_code}
                      </div>
                      <div className="text-[#475569] mt-0.5 tabular-nums">
                        Order {fg.production_order_number} → {fg.warehouse_code} ({formatNumber(fg.completed_qty - fg.received_qty)} menunggu)
                      </div>
                    </div>
                    {hasPermission('inventory.write') && (
                      <Button
                        size="sm"
                        variant="amber"
                        onClick={() =>
                          setConfirmAction({
                            title: `Check-In Kendaraan · ${fg.reference_number}`,
                            message: `Terima ${formatNumber(fg.completed_qty - fg.received_qty)} unit ${fg.model_code} ke stok tersedia gudang ${fg.warehouse_code}?`,
                            confirmLabel: 'Check-In Kendaraan',
                            variant: 'amber',
                            onConfirm: () => postFgGrn(fg),
                          })
                        }
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Check-In
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {(section === 'all' || section === 'transfers') && (
        <Card
          title="Transfer Stok Antar Gudang"
          help="Mendukung komponen (PART) maupun kendaraan jadi (FINISHED_GOOD). Selisih antara jumlah berangkat dan diterima dicatat otomatis sebagai susut transfer di buku besar."
        >
          {transfers.length === 0 ? (
            <EmptyState title="Belum ada transfer stok" description="Buat permintaan transfer stok untuk memindahkan komponen atau kendaraan antar gudang." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Transfer</th>
                    <th className="py-2.5 px-3 font-semibold">Rute</th>
                    <th className="py-2.5 px-3 font-semibold">Item</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Diterima / Diminta</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {transfers.map((t) => {
                    const shrink =
                      t.status === 'RECEIVED' && Number(t.dispatched_qty) > Number(t.received_qty)
                        ? Number(t.dispatched_qty) - Number(t.received_qty)
                        : 0;
                    return (
                      <tr key={t.transfer_id} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{t.transfer_number}</td>
                        <td className="py-2.5 px-3 font-mono">
                          {t.origin_code} → {t.destination_code}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-semibold text-[#0F172A]">
                            {itemCodeMap.get(t.item_id) || t.item_id}
                          </div>
                          <div className="text-[11px] text-[#64748B]">{formatDomainToken(t.item_type)}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div>
                            {formatNumber(t.received_qty)} / {formatNumber(t.requested_qty)}
                          </div>
                          {shrink > 0 && (
                            <div className="text-[11px] text-[#B45309]">Selisih: -{formatNumber(shrink)}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3"><StatusBadge status={t.status} /></td>
                        <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                          {hasPermission('inventory.write') && t.status === 'DRAFT' && (
                            <Button size="sm" variant="secondary" onClick={() => transitionTransfer(t.transfer_id, 'SUBMIT')}>
                              Ajukan
                            </Button>
                          )}
                          {hasPermission('inventory.approve') && t.status === 'REQUESTED' && (
                            <>
                              <Button size="sm" variant="primary" onClick={() => transitionTransfer(t.transfer_id, 'APPROVE')}>
                                Setujui
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => {
                                  setRejectTrfTarget(t);
                                  setRejectTrfComment('');
                                }}
                              >
                                Tolak
                              </Button>
                            </>
                          )}
                          {hasPermission('inventory.write') && t.status === 'APPROVED' && (
                            <Button size="sm" variant="secondary" onClick={() => handleDispatchTransfer(t.transfer_id)}>
                              Berangkatkan
                            </Button>
                          )}
                          {hasPermission('inventory.write') && t.status === 'IN_TRANSIT' && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                setReceiveTarget(t);
                                setReceiveForm({
                                  receivedQty: Number(t.dispatched_qty || t.requested_qty),
                                  discrepancyNote: '',
                                });
                              }}
                            >
                              Terima
                            </Button>
                          )}
                          {hasPermission('inventory.write') && ['DRAFT', 'REQUESTED', 'APPROVED'].includes(t.status) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setConfirmAction({
                                  title: `Batalkan Transfer ${t.transfer_number}`,
                                  message: `Batalkan transfer stok ${t.transfer_number} (${t.origin_code} → ${t.destination_code})?`,
                                  confirmLabel: 'Batalkan',
                                  variant: 'danger',
                                  onConfirm: () => transitionTransfer(t.transfer_id, 'CANCEL', 'Dibatalkan oleh pengguna'),
                                })
                              }
                            >
                              Batal
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {(section === 'all' || section === 'dealer-stock-swap') && (
        <Card
          title="Pertukaran Stok Antar Dealer"
          help="Menyeimbangkan kendaraan jadi antar gudang dealer. Persetujuan mengikuti aturan anti self-approval (pengusul tidak dapat menyetujui usulannya sendiri)."
          provenance="SYNTHETIC"
        >
          {swapRecs.length > 0 && (
            <div className="mb-4 space-y-2">
              <div className="text-xs font-semibold text-[#0F172A]">Rekomendasi Penyeimbangan Jaringan</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {swapRecs.slice(0, 4).map((rec, idx) => (
                  <div
                    key={`${rec.sourceDealerId}-${rec.targetDealerId}-${rec.modelId}-${idx}`}
                    className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-mono font-bold text-[#0F172A]">
                        {rec.modelCode} · {formatNumber(rec.suggestedSwapQty)} unit
                      </div>
                      <div className="text-[#475569] mt-0.5">
                        {rec.sourceDealerName} → {rec.targetDealerName}
                      </div>
                    </div>
                    {hasPermission('inventory.write', 'logistics.write') && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSwapForm({
                            sourceDealerId: rec.sourceDealerId,
                            targetDealerId: rec.targetDealerId,
                            modelId: rec.modelId,
                            requestedQty: rec.suggestedSwapQty,
                            reason: `Penyeimbangan stok: surplus ${rec.sourceAvailable} vs defisit ${rec.targetDeficit}`,
                          });
                          setSwapModal(true);
                        }}
                      >
                        Usulkan
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {swaps.length === 0 ? (
            <EmptyState title="Belum ada pertukaran stok dealer" description="Usulkan pertukaran kendaraan dari rekomendasi atau tombol Pertukaran Dealer." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Nomor</th>
                    <th className="py-2.5 px-3 font-semibold">Dealer Asal → Tujuan</th>
                    <th className="py-2.5 px-3 font-semibold">Model & Jumlah</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {swaps.map((s) => (
                    <tr key={s.swap_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{s.swap_number}</td>
                      <td className="py-2.5 px-3">
                        {s.source_dealer_name} → {s.target_dealer_name}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {s.model_code} × {formatNumber(s.requested_qty)}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={s.status} /></td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {hasPermission('inventory.write', 'logistics.write') && s.status === 'DRAFT' && (
                          <Button size="sm" variant="secondary" onClick={() => transitionSwap(s.swap_id, 'PROPOSE')}>
                            Ajukan
                          </Button>
                        )}
                        {hasPermission('inventory.approve', 'logistics.approve') && ['DRAFT', 'PROPOSED'].includes(s.status) && (
                          <>
                            <Button size="sm" variant="primary" onClick={() => transitionSwap(s.swap_id, 'APPROVE')}>
                              Setujui
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => transitionSwap(s.swap_id, 'REJECT')}>
                              Tolak
                            </Button>
                          </>
                        )}
                        {hasPermission('inventory.write', 'logistics.write') && s.status === 'APPROVED' && (
                          <Button size="sm" variant="secondary" onClick={() => transitionSwap(s.swap_id, 'DISPATCH')}>
                            Berangkatkan
                          </Button>
                        )}
                        {hasPermission('inventory.write', 'logistics.write') && s.status === 'IN_TRANSIT' && (
                          <Button size="sm" variant="primary" onClick={() => transitionSwap(s.swap_id, 'COMPLETE')}>
                            Selesaikan
                          </Button>
                        )}
                        {hasPermission('inventory.write', 'logistics.write') && ['DRAFT', 'PROPOSED', 'APPROVED'].includes(s.status) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setConfirmAction({
                                title: `Batalkan Pertukaran ${s.swap_number}`,
                                message: `Batalkan pertukaran stok ${s.swap_number} (${s.source_dealer_name} → ${s.target_dealer_name})?`,
                                confirmLabel: 'Batalkan',
                                variant: 'danger',
                                onConfirm: () => transitionSwap(s.swap_id, 'CANCEL'),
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

      {(section === 'all' || section === 'goods-receipts') && (
        <Card title="Riwayat Penerimaan Barang (GRN)">
          {(grnData.receipts || []).length === 0 ? (
            <EmptyState title="Belum ada GRN dibukukan" description="Penerimaan fisik dari PO atau produksi akan tercatat di sini." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Nomor GRN</th>
                    <th className="py-2.5 px-3 font-semibold">Sumber</th>
                    <th className="py-2.5 px-3 font-semibold">Gudang</th>
                    <th className="py-2.5 px-3 font-semibold">Item</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Jumlah Diterima</th>
                    <th className="py-2.5 px-3 font-semibold">Petugas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6]">
                  {grnData.receipts.map((r: any) => (
                    <tr key={r.grn_id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">{r.grn_number}</td>
                      <td className="py-2.5 px-3 text-[#475569]">{formatDomainToken(r.source_type)}</td>
                      <td className="py-2.5 px-3 font-mono">{r.warehouse_code}</td>
                      <td className="py-2.5 px-3 font-mono">{itemCodeMap.get(r.item_id) || r.item_id}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#15803D]">
                        +{formatNumber(r.received_qty)}
                      </td>
                      <td className="py-2.5 px-3">{r.posted_by_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Modal open={trfModal} title="Buat Transfer Stok" onClose={() => setTrfModal(false)}>
        <form onSubmit={createTransfer} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Gudang Asal</label>
              <select
                required
                value={trfForm.originWarehouseId}
                onChange={(e) => setTrfForm({ ...trfForm, originWarehouseId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.warehouses || []).map((w: any) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    {w.warehouse_code} · {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Gudang Tujuan</label>
              <select
                required
                value={trfForm.destinationWarehouseId}
                onChange={(e) => setTrfForm({ ...trfForm, destinationWarehouseId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.warehouses || []).map((w: any) => (
                  <option key={w.warehouse_id} value={w.warehouse_id}>
                    {w.warehouse_code} · {w.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Jenis Item</label>
              <select
                value={trfForm.itemType}
                onChange={(e) => handleTransferItemTypeChange(e.target.value as 'PART' | 'FINISHED_GOOD')}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="PART">Komponen</option>
                <option value="FINISHED_GOOD">Kendaraan Jadi</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">
                {trfForm.itemType === 'PART' ? 'Komponen' : 'Model Kendaraan'}
              </label>
              <select
                required
                value={trfForm.itemId}
                onChange={(e) => setTrfForm({ ...trfForm, itemId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {trfForm.itemType === 'PART'
                  ? (master?.parts || []).map((p: any) => (
                      <option key={p.part_id} value={p.part_id}>
                        {p.part_code} · {p.part_name}
                      </option>
                    ))
                  : (master?.models || []).map((m: any) => (
                      <option key={m.model_id} value={m.model_id}>
                        {m.model_code} · {m.model_name}
                      </option>
                    ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Jumlah</label>
              <input
                type="number"
                min={1}
                required
                value={trfForm.requestedQty}
                onChange={(e) => setTrfForm({ ...trfForm, requestedQty: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Alasan Transfer</label>
            <input
              type="text"
              value={trfForm.reason}
              onChange={(e) => setTrfForm({ ...trfForm, reason: e.target.value })}
              placeholder="Penyeimbangan stok hub regional"
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <label className="flex items-center gap-2 text-[#475569]">
            <input
              type="checkbox"
              checked={trfForm.submitImmediately}
              onChange={(e) => setTrfForm({ ...trfForm, submitImmediately: e.target.checked })}
            />
            <span>Ajukan langsung untuk persetujuan (hapus centang untuk simpan Draf)</span>
          </label>
          <Button type="submit" variant="primary" className="w-full" disabled={!trfForm.itemId || !trfForm.originWarehouseId}>
            {trfForm.submitImmediately ? 'Buat & Ajukan Transfer' : 'Simpan Draf Transfer'}
          </Button>
        </form>
      </Modal>

      <Modal
        open={Boolean(receiveTarget)}
        title={`Terima Transfer · ${receiveTarget?.transfer_number || ''}`}
        onClose={() => setReceiveTarget(null)}
      >
        {receiveTarget && (
          <form onSubmit={handleReceiveTransfer} className="space-y-3 text-xs">
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#475569] tabular-nums">
              Rute: <strong className="font-mono text-[#0F172A]">{receiveTarget.origin_code} → {receiveTarget.destination_code}</strong> ·
              Diberangkatkan: <strong className="font-mono text-[#0F172A]">{formatNumber(receiveTarget.dispatched_qty)}</strong> unit
            </div>
            <div>
              <label className="block font-semibold mb-1">Jumlah Diterima Fisik</label>
              <input
                type="number"
                min={1}
                max={Number(receiveTarget.dispatched_qty || receiveTarget.requested_qty)}
                required
                value={receiveForm.receivedQty}
                onChange={(e) => setReceiveForm({ ...receiveForm, receivedQty: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                Catatan Selisih{' '}
                {receiveForm.receivedQty < Number(receiveTarget.dispatched_qty || receiveTarget.requested_qty)
                  ? '(Wajib jika diterima < diberangkatkan)'
                  : '(Opsional)'}
              </label>
              <input
                type="text"
                required={receiveForm.receivedQty < Number(receiveTarget.dispatched_qty || receiveTarget.requested_qty)}
                placeholder="Catatan kondisi penerimaan atau selisih transit"
                value={receiveForm.discrepancyNote}
                onChange={(e) => setReceiveForm({ ...receiveForm, discrepancyNote: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <Button type="submit" variant="primary" className="w-full">Konfirmasi Penerimaan</Button>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(rejectTrfTarget)}
        title={`Tolak Transfer · ${rejectTrfTarget?.transfer_number || ''}`}
        onClose={() => setRejectTrfTarget(null)}
      >
        <form onSubmit={handleConfirmRejectTransfer} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Alasan Penolakan</label>
            <input
              type="text"
              required
              placeholder="Tuliskan alasan penolakan transfer"
              value={rejectTrfComment}
              onChange={(e) => setRejectTrfComment(e.target.value)}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <Button type="submit" variant="danger" className="w-full">Tolak Transfer</Button>
        </form>
      </Modal>

      <Modal open={swapModal} title="Usulkan Pertukaran Stok Dealer" onClose={() => setSwapModal(false)}>
        <form onSubmit={createDealerSwap} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Dealer Asal</label>
              <select
                required
                value={swapForm.sourceDealerId}
                onChange={(e) => setSwapForm({ ...swapForm, sourceDealerId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.dealers || []).filter((d: any) => d.warehouse_id && d.status === 'ACTIVE').map((d: any) => (
                  <option key={d.dealer_id} value={d.dealer_id}>
                    {d.dealer_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Dealer Tujuan</label>
              <select
                required
                value={swapForm.targetDealerId}
                onChange={(e) => setSwapForm({ ...swapForm, targetDealerId: e.target.value })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white"
              >
                {(master?.dealers || []).filter((d: any) => d.warehouse_id && d.status === 'ACTIVE').map((d: any) => (
                  <option key={d.dealer_id} value={d.dealer_id}>
                    {d.dealer_name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Model Kendaraan</label>
              <select
                required
                value={swapForm.modelId}
                onChange={(e) => setSwapForm({ ...swapForm, modelId: e.target.value })}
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
              <label className="block font-semibold mb-1">Jumlah Unit</label>
              <input
                type="number"
                min={1}
                required
                value={swapForm.requestedQty}
                onChange={(e) => setSwapForm({ ...swapForm, requestedQty: Number(e.target.value) })}
                className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Alasan</label>
            <input
              type="text"
              required
              placeholder="Penyeimbangan stok kendaraan antar dealer"
              value={swapForm.reason}
              onChange={(e) => setSwapForm({ ...swapForm, reason: e.target.value })}
              className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <Button type="submit" variant="primary" className="w-full" disabled={!swapForm.sourceDealerId || !swapForm.modelId}>
            Ajukan Usulan Pertukaran
          </Button>
        </form>
      </Modal>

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
