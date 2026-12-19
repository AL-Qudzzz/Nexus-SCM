import React, { useEffect, useState } from 'react';
import { Check, Edit3, GitBranch, Paperclip, Plus, Send, Trash2, Wrench } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api.ts';
import { useAuth } from '../lib/authContext.tsx';
import { formatDomainToken, formatStatusLabel } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import {
  AlertBanner,
  Button,
  Card,
  KpiCard,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/ui/Primitives.tsx';
import { AttachmentsPanel, ConfirmModal, TraceabilityModal } from '../components/ui/EntityExtensions.tsx';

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
  const [carModal, setCarModal] = useState<string | null>(null);
  const [supModal, setSupModal] = useState(false);
  const [assessModal, setAssessModal] = useState(false);
  const [partsModalSupplier, setPartsModalSupplier] = useState<any>(null);
  const [expandedCarId, setExpandedCarId] = useState<string | null>(null);
  const [carForm, setCarForm] = useState({ title: '', description: '', dueDate: '2026-11-15' });
  const [supForm, setSupForm] = useState({
    supplierCode: '',
    supplierName: '',
    regionId: 'REG_JP',
    category: 'Powertrain & Hybrid Electronics',
    contactName: '',
    contactEmail: '',
  });
  const [assessForm, setAssessForm] = useState({
    supplierId: 'SUP-001',
    assessmentPeriod: '2026-Q4',
    notes: '',
    qualityScore: 90,
    deliveryScore: 88,
    sustainabilityScore: 85,
    submitImmediately: true,
  });
  const [partLinkForm, setPartLinkForm] = useState({ partId: 'PRT-001', leadTimeDays: 10, unitPrice: 120, isEligible: true });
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

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/procurement/suppliers', { method: 'POST', body: supForm });
      setSupModal(false);
      setSupForm({ supplierCode: '', supplierName: '', regionId: 'REG_JP', category: 'Powertrain & Hybrid Electronics', contactName: '', contactEmail: '' });
      setMsg({ tone: 'success', text: 'Supplier registered in registry.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to register supplier.' });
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
      setMsg({ tone: 'success', text: 'Supplier profile updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to update supplier.' });
    }
  };

  const handleAddSupplierPart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partsModalSupplier) return;
    setMsg(null);
    const existing = (partsModalSupplier.parts || []).map((p: any) => ({
      partId: p.part_id,
      leadTimeDays: Number(p.lead_time_days),
      unitPrice: Number(p.unit_price || 100),
      isEligible: p.is_eligible !== 0,
    }));
    const merged = existing.filter((p: any) => p.partId !== partLinkForm.partId);
    merged.push({
      partId: partLinkForm.partId,
      leadTimeDays: Number(partLinkForm.leadTimeDays),
      unitPrice: Number(partLinkForm.unitPrice),
      isEligible: Boolean(partLinkForm.isEligible),
    });
    try {
      const updated = await apiFetch(`/procurement/suppliers/${partsModalSupplier.supplier_id}/parts`, {
        method: 'PUT',
        body: { parts: merged },
      });
      setPartsModalSupplier(updated);
      setMsg({ tone: 'success', text: 'Supplier qualified parts catalog updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to update supplier parts.' });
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
          items: [
            { criterion: 'Quality Management System', maxScore: 100, score: Number(assessForm.qualityScore) },
            { criterion: 'On-Time Delivery Reliability', maxScore: 100, score: Number(assessForm.deliveryScore) },
            { criterion: 'Sustainability & Carbon Compliance', maxScore: 100, score: Number(assessForm.sustainabilityScore) },
          ],
        },
      });
      setAssessModal(false);
      setAssessForm({ ...assessForm, notes: '' });
      setMsg({ tone: 'success', text: assessForm.submitImmediately ? 'Supplier assessment submitted.' : 'Supplier assessment saved as draft.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to create assessment.' });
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
          items: [
            { criterion: 'Quality Management System', maxScore: 100, score: Number(editAssessment.qualityScore) },
            { criterion: 'On-Time Delivery Reliability', maxScore: 100, score: Number(editAssessment.deliveryScore) },
            { criterion: 'Sustainability & Carbon Compliance', maxScore: 100, score: Number(editAssessment.sustainabilityScore) },
          ],
        },
      });
      setEditAssessment(null);
      setMsg({ tone: 'success', text: editAssessment.submitNow ? 'Draft assessment updated & submitted.' : 'Draft assessment updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to update assessment.' });
    }
  };

  const handleReviewAssessment = async (assessmentId: string, status: 'APPROVED' | 'REJECTED') => {
    setMsg(null);
    try {
      await apiFetch(`/procurement/assessments/${assessmentId}/review`, {
        method: 'POST',
        body: { status, notes: `Assessment reviewed (${status})` },
      });
      setMsg({ tone: 'success', text: `Assessment ${formatStatusLabel(status).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Review failed.' });
    }
  };

  const handleCreateCar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!carModal) return;
    try {
      await apiFetch('/procurement/corrective-actions', {
        method: 'POST',
        body: { assessmentId: carModal, ...carForm },
      });
      setCarModal(null);
      setCarForm({ title: '', description: '', dueDate: '2026-11-15' });
      setMsg({ tone: 'success', text: 'Corrective action assigned to supplier.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to create corrective action.' });
    }
  };

  const handleVerifyCar = async (actionId: string, decision: 'CLOSED' | 'REJECTED') => {
    try {
      await apiFetch(`/procurement/corrective-actions/${actionId}/verify`, {
        method: 'POST',
        body: { decision, closureNotes: `Verified via Procurement workspace (${decision})` },
      });
      setMsg({ tone: 'success', text: `Corrective action marked ${formatStatusLabel(decision).toLowerCase()}.` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Verification failed.' });
    }
  };

  if (!supData) return <LoadingState />;

  const selectedAssessment = detailAssessmentId ? assessments.find((a) => a.assessment_id === detailAssessmentId) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers, Assessments & Corrective Actions"
        subtitle="Public Tier-1 supplier disclosures alongside active supplier scorecards and corrective action tracking."
        actions={
          hasPermission('procurement.write') && (
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setAssessModal(true)}>
                <Plus className="w-4 h-4" /> New Assessment
              </Button>
              <Button variant="primary" onClick={() => setSupModal(true)}>
                <Plus className="w-4 h-4" /> Register Supplier
              </Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: 'All Procurement Quality' },
          { key: 'suppliers', label: 'Supplier Directory' },
          { key: 'assessments', label: 'Assessments' },
          { key: 'corrective-actions', label: 'Corrective Actions' },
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <KpiCard label="Active Suppliers" value={kpis.summary.activeSuppliers} provenance="SYNTHETIC" tone="blue" />
          <KpiCard label="Assessment Coverage" value={`${kpis.summary.assessmentCoveragePct}%`} meta={`Avg score ${kpis.summary.avgAssessmentScore}/100`} provenance="SYNTHETIC" />
          <KpiCard label="CAR Closure Rate" value={`${kpis.summary.carClosureRatePct}%`} meta={`${kpis.summary.overdueCars} overdue`} provenance="SYNTHETIC" tone={kpis.summary.overdueCars > 0 ? 'amber' : 'emerald'} />
          <KpiCard label="PO Confirmation Rate" value={`${kpis.summary.poConfirmationRatePct}%`} provenance="SYNTHETIC" />
          <KpiCard label="Supplier OTD" value={`${kpis.summary.supplierOtdPct}%`} meta={`${kpis.summary.receivedPoSampleSize} received POs`} provenance="SYNTHETIC" tone="emerald" />
        </div>
      )}

      {detailSupplier && (
        <Card
          title={`Supplier Profile · ${detailSupplier.supplier_code} — ${detailSupplier.supplier_name}`}
          subtitle={`${detailSupplier.region_name} · ${detailSupplier.category}`}
          provenance="SYNTHETIC"
          action={
            <div className="flex items-center gap-2">
              {hasPermission('procurement.write') && (
                <>
                  <Button size="sm" variant="secondary" onClick={() => setEditSupplier({ ...detailSupplier })}>
                    <Edit3 className="w-3 h-3" /> Edit Supplier
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setPartsModalSupplier(detailSupplier)}>
                    <Wrench className="w-3 h-3" /> Parts Catalog
                  </Button>
                </>
              )}
              <StatusBadge status={detailSupplier.status} />
            </div>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1">
              <div className="font-semibold text-[#0F172A]">Primary Contact</div>
              <div>{detailSupplier.contact_name}</div>
              <div className="font-mono text-[#64748B]">{detailSupplier.contact_email}</div>
            </div>
            <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-1 md:col-span-2">
              <div className="font-semibold text-[#0F172A]">Qualified Parts ({(detailSupplier.parts || []).length})</div>
              <div className="flex flex-wrap gap-2 mt-1">
                {(detailSupplier.parts || []).map((p: any) => (
                  <span key={p.part_id} className="px-2 py-1 bg-white border border-[#E2E8F0] rounded font-mono">
                    {p.part_code} · {p.lead_time_days}d · ${p.unit_price}
                  </span>
                ))}
                {(detailSupplier.parts || []).length === 0 && <span className="text-[#64748B]">No parts qualified yet.</span>}
              </div>
            </div>
          </div>
        </Card>
      )}

      {selectedAssessment && (
        <Card
          title={`Assessment Detail · ${selectedAssessment.assessment_number}`}
          subtitle={`${selectedAssessment.supplier_name} · Period ${selectedAssessment.assessment_period} · Score ${selectedAssessment.total_score}/100`}
          provenance="SYNTHETIC"
          action={<StatusBadge status={selectedAssessment.status} />}
        >
          <div className="space-y-3 text-xs">
            <p className="text-[#475569]">{selectedAssessment.notes || 'No auditor notes recorded.'}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(selectedAssessment.items || []).map((it: any, idx: number) => (
                <div key={it.item_id || idx} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between">
                  <span className="font-medium text-[#0F172A]">{it.criterion}</span>
                  <span className="font-mono font-bold text-[#1E4D8C]">{it.score}/{it.max_score}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {(section === 'all' || section === 'suppliers') && (
        <>
          <Card title="Tier-1 Public Supplier Disclosures" provenance="REAL_PUBLIC">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {supData.publicAggregates.map((agg: any) => (
                <div key={agg.aggregate_id} className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                  <div className="font-mono text-xs font-bold text-[#3979C9]">{agg.fiscal_year}</div>
                  <div className="text-xl font-display font-bold tabular-nums text-[#0F172A] mt-1">{agg.supplier_count} Suppliers</div>
                  <div className="text-xs font-medium text-[#0F172A] mt-0.5">{agg.category}</div>
                  <p className="text-[11px] text-[#64748B] mt-1">{agg.scope_footnote}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Active Supplier Registry" provenance="SYNTHETIC">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Code</th>
                    <th className="py-2.5 px-3 font-semibold">Supplier Name</th>
                    <th className="py-2.5 px-3 font-semibold">Region & Category</th>
                    <th className="py-2.5 px-3 font-semibold">Qualified Parts</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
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
                      <td className="py-2.5 px-3 text-[#475569]">{s.region_name} · {s.category}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {(s.parts || []).filter((p: any) => p.is_eligible !== 0).map((p: any) => `${p.part_code} (${p.lead_time_days}d)`).join(', ') || 'None'}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge status={s.status} /></td>
                      <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                        {hasPermission('procurement.write') && (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => setEditSupplier({ ...s })}>
                              <Edit3 className="w-3 h-3" /> Edit
                            </Button>
                            <Button size="sm" variant="secondary" onClick={() => setPartsModalSupplier(s)}>
                              <Wrench className="w-3 h-3" /> Parts Catalog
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
            <Card title="Supplier Quality & Sustainability Assessments" provenance="SYNTHETIC">
              <div className="space-y-3">
                {assessments.map((a) => (
                  <div key={a.assessment_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <Link to={`/app/procurement/assessments/${a.assessment_id}`} className="font-mono font-bold text-[#1E4D8C] hover:underline">
                          {a.assessment_number}
                        </Link>
                        <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                        <StatusBadge status={a.status} />
                      </div>
                      <div className="text-[#0F172A] font-medium mt-1">{a.supplier_name} · Score {a.total_score}/100</div>
                      <div className="text-[#64748B] mt-0.5">{a.notes}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {hasPermission('procurement.write') && a.status === 'DRAFT' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setEditAssessment({
                              assessment_id: a.assessment_id,
                              assessment_number: a.assessment_number,
                              assessment_period: a.assessment_period,
                              notes: a.notes || '',
                              qualityScore: a.items?.[0]?.score ?? 90,
                              deliveryScore: a.items?.[1]?.score ?? 88,
                              sustainabilityScore: a.items?.[2]?.score ?? 85,
                              submitNow: true,
                            })
                          }
                        >
                          <Edit3 className="w-3 h-3" /> Edit
                        </Button>
                      )}
                      {hasPermission('procurement.approve') && a.status === 'SUBMITTED' && (
                        <>
                          <Button size="sm" variant="primary" onClick={() => handleReviewAssessment(a.assessment_id, 'APPROVED')}>
                            Approve
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => handleReviewAssessment(a.assessment_id, 'REJECTED')}>
                            Reject
                          </Button>
                        </>
                      )}
                      {hasPermission('procurement.write') && (
                        <Button size="sm" variant="secondary" onClick={() => setCarModal(a.assessment_id)}>
                          <Plus className="w-3 h-3" /> Issue Action
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {(section === 'all' || section === 'corrective-actions') && (
            <Card title="Corrective Actions" provenance="SYNTHETIC">
              <div className="space-y-3">
                {cars.map((c) => (
                  <div key={c.action_id} className="p-3.5 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0F172A]">{c.action_number} · {c.supplier_code}</span>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setExpandedCarId(expandedCarId === c.action_id ? null : c.action_id)}
                        >
                          <Paperclip className="w-3 h-3" /> Evidence
                        </Button>
                        <StatusBadge status={c.status} />
                      </div>
                    </div>
                    <div className="font-semibold text-[#0F172A]">{c.title}</div>
                    {c.supplier_response && (
                      <div className="p-2.5 bg-white border border-[#E2E8F0] rounded-lg text-[#334155]">
                        <strong>Supplier Response:</strong> {c.supplier_response} ({c.evidence_reference})
                      </div>
                    )}
                    {hasPermission('procurement.approve') && c.status === 'SUBMITTED' && (
                      <div className="flex items-center gap-2 pt-1">
                        <Button size="sm" variant="primary" onClick={() => handleVerifyCar(c.action_id, 'CLOSED')}>
                          <Check className="w-3 h-3" /> Verify & Close
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => handleVerifyCar(c.action_id, 'REJECTED')}>Reject</Button>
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
            </Card>
          )}
        </div>
      )}

      <Modal open={supModal} title="Register New Supplier" onClose={() => setSupModal(false)}>
        <form onSubmit={handleCreateSupplier} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Supplier Code</label>
              <input type="text" required value={supForm.supplierCode} onChange={(e) => setSupForm({ ...supForm, supplierCode: e.target.value })} placeholder="SUP-NEW-01" className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Region</label>
              <select value={supForm.regionId} onChange={(e) => setSupForm({ ...supForm, regionId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.regions || []).map((r: any) => <option key={r.region_id} value={r.region_id}>{r.region_name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Supplier Name</label>
            <input type="text" required value={supForm.supplierName} onChange={(e) => setSupForm({ ...supForm, supplierName: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Category</label>
            <input type="text" required value={supForm.category} onChange={(e) => setSupForm({ ...supForm, category: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Contact Name</label>
              <input type="text" required value={supForm.contactName} onChange={(e) => setSupForm({ ...supForm, contactName: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Contact Email</label>
              <input type="email" required value={supForm.contactEmail} onChange={(e) => setSupForm({ ...supForm, contactEmail: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
            </div>
          </div>
          <Button type="submit" variant="primary" className="w-full">Create Supplier</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editSupplier)} title={`Edit Supplier · ${editSupplier?.supplier_code || ''}`} onClose={() => setEditSupplier(null)}>
        {editSupplier && (
          <form onSubmit={handleSaveSupplierEdit} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Supplier Name</label>
                <input type="text" required value={editSupplier.supplier_name} onChange={(e) => setEditSupplier({ ...editSupplier, supplier_name: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Status</label>
                <select value={editSupplier.status} onChange={(e) => setEditSupplier({ ...editSupplier, status: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Category</label>
              <input type="text" required value={editSupplier.category} onChange={(e) => setEditSupplier({ ...editSupplier, category: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Contact Name</label>
                <input type="text" required value={editSupplier.contact_name} onChange={(e) => setEditSupplier({ ...editSupplier, contact_name: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Contact Email</label>
                <input type="email" required value={editSupplier.contact_email} onChange={(e) => setEditSupplier({ ...editSupplier, contact_email: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
              </div>
            </div>
            <Button type="submit" variant="primary" className="w-full">Save Supplier Changes</Button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(partsModalSupplier)} title={`Qualified Parts · ${partsModalSupplier?.supplier_name || ''}`} onClose={() => setPartsModalSupplier(null)}>
        {partsModalSupplier && (
          <div className="space-y-4 text-xs">
            <div className="space-y-1.5">
              {(partsModalSupplier.parts || []).length === 0 ? (
                <p className="text-[#64748B]">No parts qualified yet for this supplier.</p>
              ) : (
                partsModalSupplier.parts.map((p: any) => (
                  <div key={p.part_id} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between">
                    <div>
                      <span className="font-mono font-bold text-[#0F172A]">{p.part_code}</span> · {p.part_name}
                    </div>
                    <span className="font-mono tabular-nums text-[#475569]">
                      {p.lead_time_days}d · ${p.unit_price} · {p.is_eligible !== 0 ? 'Eligible' : 'Disabled'}
                    </span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleAddSupplierPart} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5">
              <div className="font-semibold text-[#0F172A]">Add / Update Qualified Part</div>
              <div className="grid grid-cols-3 gap-2">
                <select value={partLinkForm.partId} onChange={(e) => setPartLinkForm({ ...partLinkForm, partId: e.target.value })} className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white">
                  {(master?.parts || []).map((p: any) => <option key={p.part_id} value={p.part_id}>{p.part_code}</option>)}
                </select>
                <input type="number" min={1} required value={partLinkForm.leadTimeDays} onChange={(e) => setPartLinkForm({ ...partLinkForm, leadTimeDays: Number(e.target.value) })} placeholder="Lead days" className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white" />
                <input type="number" min={1} required value={partLinkForm.unitPrice} onChange={(e) => setPartLinkForm({ ...partLinkForm, unitPrice: Number(e.target.value) })} placeholder="Unit price" className="px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg font-mono bg-white" />
              </div>
              <Button type="submit" size="sm" variant="primary">Save Qualification</Button>
            </form>
          </div>
        )}
      </Modal>

      <Modal open={assessModal} title="Create Supplier Assessment" onClose={() => setAssessModal(false)}>
        <form onSubmit={handleCreateAssessment} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Supplier</label>
              <select value={assessForm.supplierId} onChange={(e) => setAssessForm({ ...assessForm, supplierId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {supData.suppliers.map((s: any) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_code} — {s.supplier_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Assessment Period</label>
              <input type="text" required value={assessForm.assessmentPeriod} onChange={(e) => setAssessForm({ ...assessForm, assessmentPeriod: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold mb-1">Quality (0-100)</label>
              <input type="number" min={0} max={100} required value={assessForm.qualityScore} onChange={(e) => setAssessForm({ ...assessForm, qualityScore: Number(e.target.value) })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Delivery (0-100)</label>
              <input type="number" min={0} max={100} required value={assessForm.deliveryScore} onChange={(e) => setAssessForm({ ...assessForm, deliveryScore: Number(e.target.value) })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Sustainability (0-100)</label>
              <input type="number" min={0} max={100} required value={assessForm.sustainabilityScore} onChange={(e) => setAssessForm({ ...assessForm, sustainabilityScore: Number(e.target.value) })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Auditor Notes</label>
            <textarea rows={2} required value={assessForm.notes} onChange={(e) => setAssessForm({ ...assessForm, notes: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <label className="flex items-center gap-2 text-[#475569]">
            <input type="checkbox" checked={assessForm.submitImmediately} onChange={(e) => setAssessForm({ ...assessForm, submitImmediately: e.target.checked })} />
            <span>Submit immediately for Procurement approval (uncheck to save as Draft)</span>
          </label>
          <Button type="submit" variant="primary" className="w-full">{assessForm.submitImmediately ? 'Submit Assessment' : 'Save Draft Assessment'}</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editAssessment)} title={`Edit Draft Assessment · ${editAssessment?.assessment_number || ''}`} onClose={() => setEditAssessment(null)}>
        {editAssessment && (
          <form onSubmit={handleSaveAssessmentEdit} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Assessment Period</label>
              <input type="text" required value={editAssessment.assessment_period} onChange={(e) => setEditAssessment({ ...editAssessment, assessment_period: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-semibold mb-1">Quality</label>
                <input type="number" min={0} max={100} required value={editAssessment.qualityScore} onChange={(e) => setEditAssessment({ ...editAssessment, qualityScore: Number(e.target.value) })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Delivery</label>
                <input type="number" min={0} max={100} required value={editAssessment.deliveryScore} onChange={(e) => setEditAssessment({ ...editAssessment, deliveryScore: Number(e.target.value) })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Sustainability</label>
                <input type="number" min={0} max={100} required value={editAssessment.sustainabilityScore} onChange={(e) => setEditAssessment({ ...editAssessment, sustainabilityScore: Number(e.target.value) })} className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg font-mono" />
              </div>
            </div>
            <div>
              <label className="block font-semibold mb-1">Auditor Notes</label>
              <textarea rows={2} required value={editAssessment.notes} onChange={(e) => setEditAssessment({ ...editAssessment, notes: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
            </div>
            <label className="flex items-center gap-2 text-[#475569]">
              <input type="checkbox" checked={editAssessment.submitNow} onChange={(e) => setEditAssessment({ ...editAssessment, submitNow: e.target.checked })} />
              <span>Submit assessment after saving</span>
            </label>
            <Button type="submit" variant="primary" className="w-full">Save Draft Changes</Button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(carModal)} title="Issue Corrective Action Request" onClose={() => setCarModal(null)}>
        <form onSubmit={handleCreateCar} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Action Title</label>
            <input type="text" required value={carForm.title} onChange={(e) => setCarForm({ ...carForm, title: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Description</label>
            <textarea required value={carForm.description} onChange={(e) => setCarForm({ ...carForm, description: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" rows={3} />
          </div>
          <div>
            <label className="block font-semibold mb-1">Due Date</label>
            <input type="date" required value={carForm.dueDate} onChange={(e) => setCarForm({ ...carForm, dueDate: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
          </div>
          <Button type="submit" variant="primary" className="w-full">Assign Action to Supplier</Button>
        </form>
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
  const [confirmAction, setConfirmAction] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const [traceTarget, setTraceTarget] = useState<{ entityType: string; entityId: string; label?: string } | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [prForm, setPrForm] = useState({
    notes: '',
    submitImmediately: true,
    lines: [{ partId: 'PRT-002', warehouseId: 'WH-001', quantity: 50, needByDate: '2026-11-05' }],
  });
  const [poForm, setPoForm] = useState({
    prId: '',
    supplierId: 'SUP-002',
    warehouseId: 'WH-001',
    expectedDeliveryDate: '2026-11-12',
    lines: [{ partId: 'PRT-002', orderedQty: 50 }],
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

  const createPr = async (e: React.FormEvent) => {
    e.preventDefault();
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
      setPrForm({ notes: '', submitImmediately: true, lines: [{ partId: 'PRT-002', warehouseId: 'WH-001', quantity: 50, needByDate: '2026-11-05' }] });
      setMsg({ tone: 'success', text: prForm.submitImmediately ? 'Purchase request submitted for approval.' : 'Purchase request saved as draft.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Purchase request creation failed.' });
    }
  };

  const handleSaveEditPr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPr) return;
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
      setMsg({ tone: 'success', text: 'Draft purchase request updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to update purchase request.' });
    }
  };

  const createPo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/procurement/purchase-orders', {
        method: 'POST',
        body: {
          prId: poForm.prId || null,
          supplierId: poForm.supplierId,
          warehouseId: poForm.warehouseId,
          expectedDeliveryDate: poForm.expectedDeliveryDate,
          lines: poForm.lines.map((l) => ({ partId: l.partId, orderedQty: Number(l.orderedQty) })),
        },
      });
      setPoModal(false);
      setMsg({ tone: 'success', text: 'Purchase order created in draft.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Purchase order creation failed.' });
    }
  };

  const handleSaveEditPo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPo) return;
    try {
      await apiFetch(`/procurement/purchase-orders/${editPo.po_id}`, {
        method: 'PATCH',
        body: {
          expectedDeliveryDate: editPo.expected_delivery_date,
          lines: editPo.lines.map((l: any) => ({ partId: l.partId, orderedQty: Number(l.orderedQty) })),
        },
      });
      setEditPo(null);
      setMsg({ tone: 'success', text: 'Draft purchase order updated.' });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to update purchase order.' });
    }
  };

  const transitionPo = async (poId: string, action: string, comment?: string) => {
    try {
      await apiFetch(`/procurement/purchase-orders/${poId}/transition`, { method: 'POST', body: { action, comment } });
      setMsg({ tone: 'success', text: `Purchase order updated (${formatDomainToken(action)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Order transition failed.' });
    }
  };

  const transitionPr = async (prId: string, status: string) => {
    try {
      await apiFetch(`/procurement/purchase-requests/${prId}/transition`, { method: 'POST', body: { status } });
      setMsg({ tone: 'success', text: `Purchase request updated (${formatStatusLabel(status)}).` });
      load();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Request transition failed.' });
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
        title="Purchase Requests & Orders"
        subtitle="Supplier confirmations update expected arrival schedules only; physical stock increases after warehouse inspection."
        actions={
          hasPermission('procurement.write') && (
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setPrModal(true)}><Plus className="w-4 h-4" /> New Purchase Request</Button>
              <Button variant="primary" onClick={() => setPoModal(true)}><Plus className="w-4 h-4" /> New Purchase Order</Button>
            </div>
          )
        }
      />
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <div className="flex flex-wrap items-center gap-2">
        {[
          { key: 'all', label: 'All Procurement' },
          { key: 'orders', label: 'Purchase Orders' },
          { key: 'requests', label: 'Purchase Requests' },
          { key: 'confirmations', label: 'Supplier Confirmations' },
          { key: 'receipts', label: 'Receipt Progress' },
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
          title={`Purchase Request · ${selectedPr.pr_number}`}
          subtitle={`${formatDomainToken(selectedPr.source_type)} · ${selectedPr.notes || 'No justification note'}`}
          provenance="SYNTHETIC"
          action={<StatusBadge status={selectedPr.status} />}
        >
          <div className="space-y-2 text-xs">
            {(selectedPr.lines || []).map((l: any, idx: number) => (
              <div key={l.pr_line_id || idx} className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between">
                <span className="font-mono font-bold text-[#0F172A]">{l.part_code} — {l.part_name}</span>
                <span className="font-mono tabular-nums text-[#475569]">Qty {l.quantity} · Need by {l.need_by_date}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {(section === 'all' || section === 'orders' || section === 'receipts') && (
        <Card title="Purchase Orders & Receipt Progress" provenance="SYNTHETIC">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">PO Number</th>
                  <th className="py-2.5 px-3 font-semibold">Supplier & Destination</th>
                  <th className="py-2.5 px-3 font-semibold">Lines (Ordered / Confirmed / Received)</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {pos.map((po) => (
                  <tr key={po.po_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">
                      <Link to={`/app/procurement/purchase-orders/${po.po_id}`} className="text-[#3979C9] hover:underline">
                        {po.po_number}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#0F172A]">{po.supplier_name}</div>
                      <div className="text-[11px] text-[#64748B] font-mono">{po.warehouse_code} · ETA {po.expected_delivery_date}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">
                      {(po.lines || []).map((l: any) => `${l.part_code}: ${l.ordered_qty} / ${l.confirmed_qty} / ${l.received_qty}`).join('; ')}
                      {(po.goodsReceipts || []).length > 0 && (
                        <div className="text-[11px] text-[#15803D] mt-0.5">
                          Receipts: {po.goodsReceipts.map((g: any) => g.grn_number).join(', ')}
                        </div>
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
                            <Edit3 className="w-3 h-3" /> Edit
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => transitionPo(po.po_id, 'SUBMIT')}>Submit</Button>
                        </>
                      )}
                      {hasPermission('procurement.approve') && po.status === 'PENDING_APPROVAL' && (
                        <>
                          <Button size="sm" variant="primary" onClick={() => transitionPo(po.po_id, 'APPROVE')}>Approve</Button>
                          <Button size="sm" variant="danger" onClick={() => transitionPo(po.po_id, 'REJECT', 'Rejected by Procurement Reviewer')}>Reject</Button>
                        </>
                      )}
                      {hasPermission('procurement.write') && po.status === 'APPROVED' && (
                        <Button size="sm" variant="amber" onClick={() => transitionPo(po.po_id, 'SEND')}>
                          <Send className="w-3 h-3" /> Send to Supplier
                        </Button>
                      )}
                      {hasPermission('procurement.write') && ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(po.status) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setConfirmAction({
                              title: `Cancel ${po.po_number}`,
                              message: 'Cancelling this purchase order prevents sending it to the supplier.',
                              onConfirm: () => transitionPo(po.po_id, 'CANCEL', 'Cancelled before supplier dispatch'),
                            })
                          }
                        >
                          Cancel
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setDetailPo(po)}>
                        <Paperclip className="w-3 h-3" />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setTraceTarget({ entityType: 'PURCHASE_ORDER', entityId: po.po_id, label: po.po_number })}>
                        <GitBranch className="w-3 h-3" />
                      </Button>
                      <Link to="/app/inventory/goods-receipts" className="text-[#3979C9] hover:underline font-medium">Receipts →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {(section === 'all' || section === 'confirmations') && (
        <Card title="Supplier Delivery Confirmations" subtitle="Confirmations update expected inbound timing only; warehouse receipt posts physical stock" provenance="SYNTHETIC">
          {confirmationsList.length === 0 ? (
            <p className="text-xs text-[#64748B]">No supplier delivery confirmations submitted yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {confirmationsList.map((c: any) => (
                <div key={c.confirmation_id} className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link to={`/app/procurement/purchase-orders/${c.po_id}`} className="font-mono font-bold text-[#1E4D8C] hover:underline">
                      {c.po_number}
                    </Link>
                    <span className="ml-2 text-[#0F172A] font-medium">{c.supplier_name}</span>
                    <span className="ml-2 font-mono tabular-nums text-[#475569]">
                      {formatDomainToken(c.confirmation_type)} · Confirmed {c.confirmed_qty} · ETA {c.eta_date}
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
        <Card title="Purchase Requests" provenance="SYNTHETIC">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">Request Number</th>
                  <th className="py-2.5 px-3 font-semibold">Origin</th>
                  <th className="py-2.5 px-3 font-semibold">Lines</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F6]">
                {prs.map((pr) => (
                  <tr key={pr.pr_id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#0F172A]">
                      <Link to={`/app/procurement/purchase-requests/${pr.pr_id}`} className="text-[#3979C9] hover:underline">
                        {pr.pr_number}
                      </Link>
                    </td>
                    <td className="py-2.5 px-3 text-[#475569]">{formatDomainToken(pr.source_type)}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">{(pr.lines || []).map((l: any) => `${l.part_code} (${l.quantity})`).join(', ')}</td>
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
                            <Edit3 className="w-3 h-3" /> Edit
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => transitionPr(pr.pr_id, 'SUBMITTED')}>Submit</Button>
                        </>
                      )}
                      {hasPermission('procurement.approve') && pr.status === 'SUBMITTED' && (
                        <>
                          <Button size="sm" variant="primary" onClick={() => transitionPr(pr.pr_id, 'APPROVED')}>Approve</Button>
                          <Button size="sm" variant="danger" onClick={() => transitionPr(pr.pr_id, 'REJECTED')}>Reject</Button>
                        </>
                      )}
                      {hasPermission('procurement.write') && ['DRAFT', 'SUBMITTED', 'APPROVED'].includes(pr.status) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setConfirmAction({
                              title: `Cancel ${pr.pr_number}`,
                              message: 'Are you sure you want to cancel this purchase request?',
                              onConfirm: () => transitionPr(pr.pr_id, 'CANCELLED'),
                            })
                          }
                        >
                          Cancel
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

      <Modal open={Boolean(detailPo)} title={`PO Detail & Attachments · ${detailPo?.po_number || ''}`} onClose={() => setDetailPo(null)}>
        {detailPo && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 bg-[#F8FAFC] p-3 rounded-lg border border-[#E2E8F0]">
              <div><span className="text-[#64748B]">Supplier:</span> <strong>{detailPo.supplier_name}</strong></div>
              <div><span className="text-[#64748B]">Warehouse:</span> <strong>{detailPo.warehouse_code}</strong></div>
              <div><span className="text-[#64748B]">Expected ETA:</span> <strong className="font-mono">{detailPo.expected_delivery_date}</strong></div>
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

      <Modal open={Boolean(editPo)} title={`Edit Draft ${editPo?.po_number || ''}`} onClose={() => setEditPo(null)}>
        {editPo && (
          <form onSubmit={handleSaveEditPo} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Expected Delivery</label>
              <input type="date" required value={editPo.expected_delivery_date} onChange={(e) => setEditPo({ ...editPo, expected_delivery_date: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">PO Lines</label>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setEditPo({
                      ...editPo,
                      lines: [...editPo.lines, { partId: master?.parts?.[0]?.part_id || 'PRT-002', orderedQty: 25 }],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Add Line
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
                    {(master?.parts || []).map((p: any) => <option key={p.part_id} value={p.part_id}>{p.part_code} — {p.part_name}</option>)}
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
                      aria-label="Remove line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Button type="submit" variant="primary" className="w-full">Save PO Draft</Button>
          </form>
        )}
      </Modal>

      <Modal open={prModal} title="Create Purchase Request" onClose={() => setPrModal(false)}>
        <form onSubmit={createPr} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Request Notes</label>
            <input type="text" value={prForm.notes} onChange={(e) => setPrForm({ ...prForm, notes: e.target.value })} placeholder="Material replenishment note" className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Requested Parts</label>
              <Button
                size="sm"
                type="button"
                variant="secondary"
                onClick={() =>
                  setPrForm({
                    ...prForm,
                    lines: [...prForm.lines, { partId: master?.parts?.[0]?.part_id || 'PRT-001', warehouseId: 'WH-001', quantity: 20, needByDate: '2026-11-05' }],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Add Line
              </Button>
            </div>
            {prForm.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={line.partId}
                  onChange={(e) => {
                    const next = [...prForm.lines];
                    next[idx] = { ...next[idx], partId: e.target.value };
                    setPrForm({ ...prForm, lines: next });
                  }}
                  className="col-span-5 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {(master?.parts || []).map((p: any) => <option key={p.part_id} value={p.part_id}>{p.part_code}</option>)}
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
                  className="col-span-3 px-2 py-1.5 border border-[#CBD5E1] rounded-lg font-mono"
                />
                {prForm.lines.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setPrForm({ ...prForm, lines: prForm.lines.filter((_, i) => i !== idx) })}
                    className="col-span-1 text-[#B91C1C] flex justify-center cursor-pointer"
                    aria-label="Remove line"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <label className="flex items-center gap-2 text-[#475569]">
            <input type="checkbox" checked={prForm.submitImmediately} onChange={(e) => setPrForm({ ...prForm, submitImmediately: e.target.checked })} />
            <span>Submit immediately for approval (uncheck to save as Draft)</span>
          </label>
          <Button type="submit" variant="primary" className="w-full">{prForm.submitImmediately ? 'Submit Purchase Request' : 'Save PR Draft'}</Button>
        </form>
      </Modal>

      <Modal open={Boolean(editPr)} title={`Edit Draft ${editPr?.pr_number || ''}`} onClose={() => setEditPr(null)}>
        {editPr && (
          <form onSubmit={handleSaveEditPr} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Request Notes</label>
              <input type="text" value={editPr.notes} onChange={(e) => setEditPr({ ...editPr, notes: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg" />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold">Requested Parts</label>
                <Button
                  size="sm"
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setEditPr({
                      ...editPr,
                      lines: [...editPr.lines, { partId: master?.parts?.[0]?.part_id || 'PRT-001', warehouseId: 'WH-001', quantity: 20, needByDate: '2026-11-05' }],
                    })
                  }
                >
                  <Plus className="w-3 h-3" /> Add Line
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
                    {(master?.parts || []).map((p: any) => <option key={p.part_id} value={p.part_id}>{p.part_code}</option>)}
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
                      aria-label="Remove line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Button type="submit" variant="primary" className="w-full">Save PR Draft</Button>
          </form>
        )}
      </Modal>

      <Modal open={poModal} title="Create Purchase Order" onClose={() => setPoModal(false)}>
        <form onSubmit={createPo} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Approved Request (Optional)</label>
            <select value={poForm.prId} onChange={(e) => setPoForm({ ...poForm, prId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
              <option value="">Direct Manual Purchase Order</option>
              {prs.filter((p) => p.status === 'APPROVED').map((p) => <option key={p.pr_id} value={p.pr_id}>{p.pr_number}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Supplier</label>
              <select value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.suppliers || []).map((s: any) => <option key={s.supplier_id} value={s.supplier_id}>{s.supplier_code} — {s.supplier_name}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Receiving Warehouse</label>
              <select value={poForm.warehouseId} onChange={(e) => setPoForm({ ...poForm, warehouseId: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg bg-white">
                {(master?.warehouses || []).filter((w: any) => w.warehouse_type === 'RAW_MATERIAL').map((w: any) => <option key={w.warehouse_id} value={w.warehouse_id}>{w.warehouse_code}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Expected Delivery</label>
              <input type="date" required value={poForm.expectedDeliveryDate} onChange={(e) => setPoForm({ ...poForm, expectedDeliveryDate: e.target.value })} className="w-full px-3 py-2 border border-[#CBD5E1] rounded-lg font-mono" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="font-semibold">Order Lines</label>
              <Button
                size="sm"
                type="button"
                variant="secondary"
                onClick={() =>
                  setPoForm({
                    ...poForm,
                    lines: [...poForm.lines, { partId: master?.parts?.[0]?.part_id || 'PRT-001', orderedQty: 25 }],
                  })
                }
              >
                <Plus className="w-3 h-3" /> Add Line
              </Button>
            </div>
            {poForm.lines.map((line, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={line.partId}
                  onChange={(e) => {
                    const next = [...poForm.lines];
                    next[idx] = { ...next[idx], partId: e.target.value };
                    setPoForm({ ...poForm, lines: next });
                  }}
                  className="col-span-7 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                >
                  {(master?.parts || []).map((p: any) => <option key={p.part_id} value={p.part_id}>{p.part_code} — {p.part_name}</option>)}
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
                    aria-label="Remove line"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <Button type="submit" variant="primary" className="w-full">Create Draft Order</Button>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || 'Confirm'}
        message={confirmAction?.message || ''}
        confirmLabel="Confirm Cancellation"
        onConfirm={() => confirmAction?.onConfirm()}
        onClose={() => setConfirmAction(null)}
      />

      <TraceabilityModal target={traceTarget} onClose={() => setTraceTarget(null)} />
    </div>
  );
}

