import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  GitBranch,
  KeyRound,
  Monitor,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { apiDownload, apiFetch, ApiError } from '../../lib/api.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { formatDomainToken, formatStatusLabel } from '../../lib/format.ts';
import { Link, useRouter } from '../../lib/router.tsx';
import { AlertBanner, Button, Card, Modal, PageHeader, StatusBadge } from './Primitives.tsx';

export function AttachmentsPanel({
  entityType,
  entityId,
  canUpload = false,
  title = 'Lampiran Dokumen',
  compact = false,
}: {
  entityType: string;
  entityId: string;
  canUpload?: boolean;
  title?: string;
  compact?: boolean;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const load = useCallback(() => {
    if (!entityType || !entityId) return;
    apiFetch<any[]>(
      `/attachments?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`
    )
      .then(setItems)
      .catch(() => setItems([]));
  }, [entityType, entityId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      const form = new FormData();
      form.append('entityType', entityType);
      form.append('entityId', entityId);
      form.append('file', file);
      await apiFetch('/attachments', { method: 'POST', body: form });
      setMsg({ tone: 'success', text: `Berkas ${file.name} berhasil diunggah.` });
      load();
    } catch (err) {
      setMsg({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Gagal mengunggah berkas.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async (att: any) => {
    setMsg(null);
    try {
      await apiDownload(`/attachments/${att.attachment_id}/download`, att.file_name);
    } catch (err) {
      setMsg({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Gagal mengunduh berkas.',
      });
    }
  };

  return (
    <div
      className={
        compact
          ? 'pt-3 border-t border-[#EEF2F6] space-y-2 text-xs'
          : 'p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5 text-xs'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-[#3979C9]" />
          <span>
            {title} ({items.length})
          </span>
        </div>
        {canUpload && (
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#CBD5E1] text-[#0F172A] font-medium hover:bg-[#F1F5F9] cursor-pointer">
            <Upload className="w-3 h-3 text-[#3979C9]" />
            <span>{busy ? 'Mengunggah...' : 'Unggah PDF / Gambar'}</span>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={handleUpload}
              disabled={busy}
              className="hidden"
            />
          </label>
        )}
      </div>

      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      {items.length === 0 ? (
        <div className="text-[11px] text-[#64748B]">Belum ada lampiran.</div>
      ) : (
        <div className="space-y-1.5">
          {items.map((att) => (
            <div
              key={att.attachment_id}
              className="flex items-center justify-between gap-2 px-2.5 py-2 bg-white border border-[#E2E8F0] rounded-lg"
            >
              <div className="min-w-0">
                <div className="font-medium text-[#0F172A] truncate">{att.file_name}</div>
                <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                  {Math.max(1, Math.round((att.file_size_bytes || 0) / 1024))} KB ·{' '}
                  {att.uploaded_by_name || 'Pengguna'} · {att.created_at?.slice(0, 10) || '—'}
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => handleDownload(att)}>
                <Download className="w-3 h-3" /> Unduh
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TraceabilityModal({
  target,
  onClose,
}: {
  target: { entityType: string; entityId: string; label?: string } | null;
  onClose: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setData(null);
      setError(null);
      return;
    }
    setData(null);
    setError(null);
    apiFetch(
      `/workflow/traceability?entityType=${encodeURIComponent(target.entityType)}&entityId=${encodeURIComponent(target.entityId)}`
    )
      .then(setData)
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : 'Gagal memuat riwayat ketertelusuran.')
      );
  }, [target]);

  return (
    <Modal
      open={Boolean(target)}
      title={`Ketertelusuran · ${target?.label || target?.entityId || ''}`}
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        {error && <AlertBanner tone="error" message={error} />}
        {!error && !data && <div className="text-[#64748B]">Memuat riwayat alur kerja...</div>}
        {data && (
          <>
            {data.relatedLinks?.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-[#3979C9]" /> Dokumen Terkait
                </div>
                {data.relatedLinks.map((lnk: any) => (
                  <div
                    key={`${lnk.entityType}-${lnk.entityId}`}
                    className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="text-[#64748B]">{formatDomainToken(lnk.entityType)}:</span>{' '}
                      <span className="font-mono font-bold text-[#0F172A]">{lnk.reference}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <StatusBadge status={lnk.status} />
                      <Link
                        to={lnk.route}
                        onClick={onClose}
                        className="text-[#3979C9] font-semibold hover:underline"
                      >
                        Buka →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="font-semibold text-[#0F172A]">Riwayat Transisi</div>
              {(data.events || []).length === 0 ? (
                <div className="text-[#64748B]">Belum ada transisi tercatat.</div>
              ) : (
                data.events.map((ev: any) => (
                  <div
                    key={ev.event_id}
                    className="p-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-semibold text-[#0F172A]">
                        {formatDomainToken(ev.event_type)}
                      </span>{' '}
                      <span className="text-[#475569]">
                        ({ev.previous_status ? formatStatusLabel(ev.previous_status) : 'Baru'} →{' '}
                        {formatStatusLabel(ev.new_status)})
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                      {ev.actor_name || 'Sistem'} · {ev.occurred_at?.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                ))
              )}
            </div>

            {(data.approvals || []).length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-[#0F172A]">Riwayat Persetujuan</div>
                {data.approvals.map((apr: any) => (
                  <div
                    key={apr.approval_id}
                    className="p-2.5 bg-white border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-medium text-[#0F172A]">
                        Diajukan oleh {apr.submitted_by_name || apr.submitted_by}
                        {apr.decided_by_name ? ` · Diputuskan oleh ${apr.decided_by_name}` : ''}
                      </div>
                      {apr.comment && <div className="text-[#64748B] mt-0.5">{apr.comment}</div>}
                    </div>
                    <StatusBadge status={apr.status} />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

export function AccountSecurityPanel() {
  const { user, refreshUser, logout } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [sessions, setSessions] = useState<any[]>([]);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadSessions = useCallback(() => {
    apiFetch<any[]>('/auth/sessions').then(setSessions).catch(() => {});
  }, []);

  useEffect(() => {
    setDisplayName(user?.displayName || '');
    loadSessions();
  }, [user?.displayName, loadSessions]);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      await apiFetch('/auth/me', {
        method: 'PATCH',
        body: { displayName },
      });
      await refreshUser();
      setMsg({ tone: 'success', text: 'Nama tampilan diperbarui.' });
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal memperbarui profil.' });
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setMsg({ tone: 'error', text: 'Kata sandi baru dan konfirmasi tidak cocok.' });
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword },
      });
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setMsg({ tone: 'success', text: 'Kata sandi diperbarui dan sesi lain telah diakhiri.' });
      loadSessions();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengubah kata sandi.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSession = async (sessionId: string, isCurrent: boolean) => {
    setMsg(null);
    try {
      await apiFetch(`/auth/sessions/${sessionId}`, { method: 'DELETE' });
      if (isCurrent) {
        await logout();
        return;
      }
      setMsg({ tone: 'success', text: 'Sesi diakhiri.' });
      loadSessions();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Gagal mengakhiri sesi.' });
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <form onSubmit={handleProfileSave} className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
        <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
          <UserCheck className="w-3.5 h-3.5 text-[#3979C9]" /> Detail Profil
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Nama Tampilan</label>
            <input
              type="text"
              required
              minLength={2}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Peran & Cakupan</label>
            <div className="px-3 py-1.5 border border-[#E2E8F0] rounded-lg bg-white text-[#475569]">
              {user?.roleName || user?.roleCode} · {user?.regionScope ? formatDomainToken(user.regionScope) : 'Global'}
            </div>
          </div>
        </div>
        <Button type="submit" size="sm" variant="primary" disabled={busy}>
          Simpan Nama
        </Button>
      </form>

      <form onSubmit={handleChangePassword} className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
        <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
          <KeyRound className="w-3.5 h-3.5 text-[#3979C9]" /> Ubah Kata Sandi
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold mb-1">Kata Sandi Saat Ini</label>
            <input
              type="password"
              required
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Kata Sandi Baru (min. 10 karakter)</label>
            <input
              type="password"
              required
              minLength={10}
              value={pwForm.newPassword}
              onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
              className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Konfirmasi Kata Sandi</label>
            <input
              type="password"
              required
              minLength={10}
              value={pwForm.confirmPassword}
              onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
              className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
            />
          </div>
        </div>
        <Button type="submit" size="sm" variant="secondary" disabled={busy}>
          Perbarui Kata Sandi
        </Button>
      </form>

      <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5">
        <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
          <Monitor className="w-3.5 h-3.5 text-[#3979C9]" /> Sesi Aktif ({sessions.length})
        </div>
        <div className="space-y-1.5 max-h-56 overflow-y-auto">
          {sessions.map((s) => (
            <div
              key={s.session_id}
              className="p-2.5 bg-white border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-mono font-semibold text-[#0F172A]">
                  {s.session_id} {s.is_current ? '· Sesi ini' : ''}
                </div>
                <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                  Terbit {s.issued_at?.slice(0, 16).replace('T', ' ')} · Kedaluwarsa{' '}
                  {s.expires_at?.slice(0, 16).replace('T', ' ')}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={s.is_active ? 'ACTIVE' : 'INACTIVE'} />
                {s.is_active && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleRevokeSession(s.session_id, Boolean(s.is_current))}
                  >
                    <Trash2 className="w-3 h-3" /> {s.is_current ? 'Keluar' : 'Cabut'}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Konfirmasi',
  variant = 'danger',
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'primary' | 'danger' | 'amber';
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <div className="space-y-4 text-xs">
        <div className="flex items-start gap-3 p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg text-[#92400E]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">{message}</p>
        </div>
        <div className="flex items-center justify-end gap-2">
          <Button size="sm" variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            size="sm"
            variant={variant}
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function ProfilePage() {
  const { user } = useAuth();
  return (
    <div className="space-y-5">
      <PageHeader title="Profil & Keamanan" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card title="Identitas Akun" className="lg:col-span-4">
          <dl className="space-y-3 text-xs">
            <div>
              <dt className="text-[#64748B]">Email</dt>
              <dd className="font-mono font-semibold text-[#0F172A] mt-0.5">{user?.email}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Peran</dt>
              <dd className="font-semibold text-[#0F172A] mt-0.5">{user?.roleName || user?.roleCode}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Cakupan Wilayah</dt>
              <dd className="font-mono text-[#0F172A] mt-0.5">
                {user?.regionScope ? formatDomainToken(user.regionScope) : 'Global'}
              </dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Hak Akses Aktif</dt>
              <dd className="font-mono text-[11px] text-[#475569] mt-0.5">
                {(user?.permissions || []).length} izin
              </dd>
            </div>
          </dl>
        </Card>
        <Card title="Keamanan & Sesi" className="lg:col-span-8">
          <AccountSecurityPanel />
        </Card>
      </div>
    </div>
  );
}

export function NotFoundPage({
  fallbackRoute = '/app/overview',
  fallbackLabel = 'Kembali ke Ruang Kerja',
}: {
  fallbackRoute?: string;
  fallbackLabel?: string;
}) {
  const { navigate, pathname } = useRouter();
  return (
    <div className="max-w-md mx-auto mt-14 bg-white border border-[#E2E8F0] rounded-xl p-7 text-center space-y-4">
      <div className="w-10 h-10 rounded-full bg-[#EDF2FA] text-[#1E4D8C] mx-auto grid place-items-center font-display font-bold text-sm">
        404
      </div>
      <h1 className="text-lg font-display font-bold text-[#0F172A]">Halaman Tidak Ditemukan</h1>
      <p className="text-xs text-[#64748B]">
        Rute <span className="font-mono text-[#0F172A]">{pathname}</span> tidak tersedia.
      </p>
      <div className="pt-1">
        <Button variant="primary" onClick={() => navigate(fallbackRoute)}>
          {fallbackLabel}
        </Button>
      </div>
    </div>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Terjadi kesalahan tampilan yang tidak terduga.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4 text-center">
            <AlertTriangle className="w-8 h-8 text-[#B91C1C] mx-auto" />
            <h1 className="text-base font-display font-bold text-[#0F172A]">Pemulihan Ruang Kerja</h1>
            <p className="text-xs text-[#475569]">{this.state.message}</p>
            <Button
              variant="primary"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.assign('/app/overview');
              }}
            >
              Muat Ulang
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export { Plus };
