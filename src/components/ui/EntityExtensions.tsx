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
  title = 'Attachments & Supporting Files',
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
      setMsg({ tone: 'success', text: `Uploaded ${file.name}.` });
      load();
    } catch (err) {
      setMsg({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'File upload failed.',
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
        text: err instanceof ApiError ? err.message : 'Download failed.',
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
            <span>{busy ? 'Uploading...' : 'Attach PDF / Image'}</span>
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

      {msg && (
        <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />
      )}

      {items.length === 0 ? (
        <div className="text-[11px] text-[#64748B]">No files attached yet.</div>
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
                  {att.uploaded_by_name || 'User'} · {att.uploaded_at?.slice(0, 10)}
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => handleDownload(att)}>
                <Download className="w-3 h-3" /> Download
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
        setError(err instanceof ApiError ? err.message : 'Unable to load workflow lineage.')
      );
  }, [target]);

  return (
    <Modal
      open={Boolean(target)}
      title={`Traceability · ${target?.label || target?.entityId || ''}`}
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        {error && <AlertBanner tone="error" message={error} />}
        {!error && !data && <div className="text-[#64748B]">Loading workflow trail...</div>}
        {data && (
          <>
            {data.relatedLinks?.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-[#3979C9]" /> Linked Records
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
                        Open →
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="font-semibold text-[#0F172A]">Workflow Events</div>
              {(data.events || []).length === 0 ? (
                <div className="text-[#64748B]">No workflow transitions recorded yet.</div>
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
                        ({ev.previous_status ? formatStatusLabel(ev.previous_status) : 'New'} →{' '}
                        {formatStatusLabel(ev.new_status)})
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                      {ev.actor_name || 'System'} · {ev.occurred_at?.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                ))
              )}
            </div>

            {(data.approvals || []).length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-[#0F172A]">Approval History</div>
                {data.approvals.map((apr: any) => (
                  <div
                    key={apr.approval_id}
                    className="p-2.5 bg-white border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-medium text-[#0F172A]">
                        Submitted by {apr.submitted_by_name || apr.submitted_by}
                        {apr.decided_by_name ? ` · Decided by ${apr.decided_by_name}` : ''}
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
      setMsg({ tone: 'success', text: 'Profile display name updated.' });
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to update profile.' });
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setMsg({ tone: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword },
      });
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setMsg({ tone: 'success', text: 'Password updated and other sessions revoked.' });
      loadSessions();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Password change failed.' });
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
      setMsg({ tone: 'success', text: 'Session revoked.' });
      loadSessions();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof ApiError ? err.message : 'Failed to revoke session.' });
    }
  };

  return (
    <div className="space-y-5 text-xs">
      {msg && <AlertBanner tone={msg.tone} message={msg.text} onDismiss={() => setMsg(null)} />}

      <form onSubmit={handleProfileSave} className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
        <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
          <UserCheck className="w-3.5 h-3.5 text-[#3979C9]" /> Profile Details
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold mb-1">Display Name</label>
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
            <label className="block font-semibold mb-1">Role & Scope</label>
            <div className="px-3 py-1.5 border border-[#E2E8F0] rounded-lg bg-white text-[#475569]">
              {user?.roleName || user?.roleCode} · {user?.regionScope || 'Global'}
            </div>
          </div>
        </div>
        <Button type="submit" size="sm" variant="primary" disabled={busy}>
          Save Display Name
        </Button>
      </form>

      <form onSubmit={handleChangePassword} className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-3">
        <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
          <KeyRound className="w-3.5 h-3.5 text-[#3979C9]" /> Change Password
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold mb-1">Current Password</label>
            <input
              type="password"
              required
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              className="w-full px-3 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">New Password (10+ chars)</label>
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
            <label className="block font-semibold mb-1">Confirm New Password</label>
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
          Update Password
        </Button>
      </form>

      <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5">
        <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
          <Monitor className="w-3.5 h-3.5 text-[#3979C9]" /> Active & Recent Sessions ({sessions.length})
        </div>
        <div className="space-y-1.5 max-h-56 overflow-y-auto">
          {sessions.map((s) => (
            <div
              key={s.session_id}
              className="p-2.5 bg-white border border-[#E2E8F0] rounded-lg flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-mono font-semibold text-[#0F172A]">
                  {s.session_id} {s.is_current ? '· Current' : ''}
                </div>
                <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                  Issued {s.issued_at?.slice(0, 16).replace('T', ' ')} · Expires {s.expires_at?.slice(0, 16).replace('T', ' ')}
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
                    <Trash2 className="w-3 h-3" /> {s.is_current ? 'Sign out' : 'Revoke'}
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
  confirmLabel = 'Confirm',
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
            Cancel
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
    <div className="space-y-6">
      <PageHeader
        title="Profile & Session Security"
        subtitle="Manage your workspace display name, password credentials, and active authenticated sessions."
      />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card title="Account Identity" className="lg:col-span-4">
          <dl className="space-y-3 text-xs">
            <div>
              <dt className="text-[#64748B]">Email Address</dt>
              <dd className="font-mono font-semibold text-[#0F172A] mt-0.5">{user?.email}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Assigned Role</dt>
              <dd className="font-semibold text-[#0F172A] mt-0.5">{user?.roleName || user?.roleCode}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Regional Scope</dt>
              <dd className="font-mono text-[#0F172A] mt-0.5">{user?.regionScope || 'GLOBAL'}</dd>
            </div>
            <div>
              <dt className="text-[#64748B]">Active Permissions</dt>
              <dd className="font-mono text-[11px] text-[#475569] mt-0.5">
                {(user?.permissions || []).length} permission grants
              </dd>
            </div>
          </dl>
        </Card>
        <Card title="Security & Active Sessions" className="lg:col-span-8">
          <AccountSecurityPanel />
        </Card>
      </div>
    </div>
  );
}

export function NotFoundPage({ fallbackRoute = '/app/overview', fallbackLabel = 'Return to Workspace' }: { fallbackRoute?: string; fallbackLabel?: string }) {
  const { navigate, pathname } = useRouter();
  return (
    <div className="max-w-lg mx-auto mt-14 bg-white border border-[#E2E8F0] rounded-2xl p-7 text-center space-y-4">
      <div className="w-11 h-11 rounded-full bg-[#EDF2FA] text-[#1E4D8C] mx-auto grid place-items-center font-display font-bold">
        404
      </div>
      <h1 className="text-xl font-display font-bold text-[#0F172A]">Page Not Found</h1>
      <p className="text-xs text-[#64748B] leading-relaxed">
        The requested route <span className="font-mono text-[#0F172A]">{pathname}</span> does not exist in this workspace.
      </p>
      <div className="flex items-center justify-center gap-2 pt-2">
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
    return { hasError: true, message: error?.message || 'Unexpected workspace rendering error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4 text-center">
            <AlertTriangle className="w-8 h-8 text-[#B91C1C] mx-auto" />
            <h1 className="text-lg font-display font-bold text-[#0F172A]">Workspace Recovery</h1>
            <p className="text-xs text-[#475569]">{this.state.message}</p>
            <Button
              variant="primary"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.assign('/app/overview');
              }}
            >
              Reload Workspace
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export { Plus };

