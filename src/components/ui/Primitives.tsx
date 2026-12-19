import React from 'react';
import { AlertCircle, CheckCircle2, FileWarning, Loader2, X } from 'lucide-react';
import { formatProvenanceLabel, formatStatusLabel } from '../../lib/format.ts';

export type ProvenanceType = 'REAL_PUBLIC' | 'CASE_REFERENCE' | 'SYNTHETIC' | 'INDUSTRY_CONTEXT';

export function ProvenanceBadge({ status }: { status: ProvenanceType | string }) {
  const toneMap: Record<string, string> = {
    REAL_PUBLIC: 'text-[#1E4D8C]',
    CASE_REFERENCE: 'text-[#4338CA]',
    SYNTHETIC: 'text-[#92400E]',
    INDUSTRY_CONTEXT: 'text-[#475569]',
  };
  return (
    <span className={`inline-flex items-center text-xs font-medium ${toneMap[status] || 'text-[#64748B]'}`}>
      {formatProvenanceLabel(status)}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const upper = (status || '').toUpperCase();
  let cls = 'text-[#475569]';
  if (
    [
      'APPROVED',
      'RELEASED',
      'RELEASED_TO_PRODUCTION',
      'DELIVERED',
      'RECEIVED',
      'AVAILABLE',
      'SUCCEEDED',
      'PUBLISHED',
      'ACTIVE',
      'CLOSED',
      'FULFILLED',
      'POSTED',
      'ACKNOWLEDGED',
      'VERIFIED',
      'RESOLVED',
      'HEALTHY',
      'CONFIRMED',
      'COMPLETED',
    ].includes(upper)
  ) {
    cls = 'text-[#15803D]';
  } else if (
    [
      'UNDER_REVIEW',
      'SUBMITTED',
      'PENDING',
      'PENDING_APPROVAL',
      'PENDING_GRN',
      'IN_PROGRESS',
      'IN_TRANSIT',
      'DISPATCHED',
      'PARTIALLY_CONFIRMED',
      'PARTIALLY_RECEIVED',
      'PARTIALLY_DELIVERED',
      'PARTIAL_GRN',
      'ON_ORDER',
      'ASSIGNED',
      'RESERVED',
      'READY',
      'GENERATED',
      'STAGED',
      'VALIDATED',
      'WARNING',
      'BELOW_ROP',
      'PLANNED',
      'SENT',
    ].includes(upper)
  ) {
    cls = 'text-[#B45309]';
  } else if (
    [
      'SHORTAGE',
      'CRITICAL',
      'REJECTED',
      'EXCEPTION',
      'CANCELLED',
      'VALIDATION_FAILED',
      'FAILED',
      'OPEN',
      'INACTIVE',
      'ON_HOLD',
    ].includes(upper)
  ) {
    cls = 'text-[#B91C1C]';
  }

  return (
    <span className={`inline-flex items-center text-xs font-semibold whitespace-nowrap ${cls}`}>
      {formatStatusLabel(status)}
    </span>
  );
}

export function Card({
  title,
  subtitle,
  action,
  provenance,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  provenance?: ProvenanceType;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white border border-[#E2E8F0] rounded-xl ${className}`}>
      {(title || action || provenance) && (
        <div className="px-5 py-4 border-b border-[#EEF2F6] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              {title && (
                <h3 className="text-[15px] font-display font-semibold tracking-[-0.01em] text-[#0F172A]">
                  {title}
                </h3>
              )}
              {provenance && (
                <>
                  <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                  <ProvenanceBadge status={provenance} />
                </>
              )}
            </div>
            {subtitle && <p className="text-xs text-[#64748B] mt-1 leading-relaxed">{subtitle}</p>}
          </div>
          {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function KpiCard({
  label,
  value,
  meta,
  provenance,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  meta?: string;
  provenance?: ProvenanceType;
  tone?: 'neutral' | 'blue' | 'amber' | 'emerald' | 'crimson';
}) {
  const accentMap: Record<string, string> = {
    neutral: 'text-[#0F172A]',
    blue: 'text-[#1E4D8C]',
    amber: 'text-[#B45309]',
    emerald: 'text-[#15803D]',
    crimson: 'text-[#B91C1C]',
  };
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="text-xs font-medium text-[#64748B]">{label}</span>
      </div>
      <div className={`text-2xl font-display font-bold tabular-nums tracking-[-0.02em] ${accentMap[tone]}`}>
        {value}
      </div>
      {(meta || provenance) && (
        <p className="text-xs text-[#64748B] mt-2 flex items-center gap-1.5 flex-wrap">
          {meta && <span>{meta}</span>}
          {meta && provenance && <span aria-hidden="true">·</span>}
          {provenance && <ProvenanceBadge status={provenance} />}
        </p>
      )}
    </div>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  disabled,
  onClick,
  className = '',
}: {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'amber';
  size?: 'sm' | 'md';
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const sizeCls = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm';
  const varCls: Record<string, string> = {
    primary: 'bg-[#3979C9] text-white hover:bg-[#2B62A8] border border-transparent',
    amber: 'bg-[#E8B63E] text-[#0F172A] hover:bg-[#D9A52A] border border-transparent font-semibold',
    secondary: 'bg-white text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F8FAFC]',
    danger: 'bg-[#B91C1C] text-white hover:bg-[#991B1B] border border-transparent',
    ghost: 'bg-transparent text-[#475569] hover:bg-[#EDF2FA] hover:text-[#0F172A] border border-transparent',
  };
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${sizeCls} ${varCls[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function PageHeader({
  title,
  subtitle,
  provenance,
  actions,
}: {
  title: string;
  subtitle?: string;
  provenance?: ProvenanceType;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
      <div className="max-w-3xl">
        <h1 className="text-xl sm:text-2xl font-display font-bold tracking-[-0.02em] text-[#0F172A] text-balance">
          {title}
        </h1>
        {(subtitle || provenance) && (
          <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
            {subtitle && <span>{subtitle}</span>}
            {subtitle && provenance && <span aria-hidden="true" className="text-[#CBD5E1] mx-2">·</span>}
            {provenance && <ProvenanceBadge status={provenance} />}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="py-10 px-4 text-center border border-dashed border-[#CBD5E1] rounded-xl bg-[#F8FAFC]">
      <FileWarning className="w-7 h-7 text-[#64748B] mx-auto mb-2" />
      <p className="text-sm font-semibold text-[#0F172A]">{title}</p>
      <p className="text-xs text-[#64748B] mt-1 max-w-md mx-auto">{description}</p>
    </div>
  );
}

export function LoadingState({ label = 'Loading workspace records...' }: { label?: string }) {
  return (
    <div className="py-12 flex items-center justify-center gap-2.5 text-sm text-[#475569]">
      <Loader2 className="w-4 h-4 animate-spin text-[#3979C9]" />
      <span>{label}</span>
    </div>
  );
}

export function AlertBanner({
  tone = 'info',
  message,
  onDismiss,
}: {
  tone?: 'error' | 'success' | 'info' | 'warning';
  message: string;
  onDismiss?: () => void;
}) {
  const styles: Record<string, string> = {
    error: 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]',
    success: 'bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]',
    warning: 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]',
    info: 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E40AF]',
  };
  return (
    <div className={`px-4 py-3 rounded-xl border text-sm flex items-center justify-between gap-3 mb-4 ${styles[tone]}`}>
      <div className="flex items-center gap-2">
        {tone === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="p-0.5 hover:opacity-75 cursor-pointer" aria-label="Dismiss alert">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function ImageWithFallback({
  src,
  alt,
  className = '',
  fallbackLabel,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  if (failed) {
    return (
      <div className={`bg-[#EDF2FA] border border-[#D9E2EC] flex items-center justify-center text-xs text-[#475569] p-4 ${className}`}>
        {fallbackLabel || alt}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
        <div className="px-5 py-4 border-b border-[#EEF2F6] flex items-center justify-between">
          <h3 className="text-base font-display font-semibold text-[#0F172A]">{title}</h3>
          <button type="button" onClick={onClose} className="text-[#64748B] hover:text-[#0F172A] p-1 cursor-pointer" aria-label="Close modal">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
