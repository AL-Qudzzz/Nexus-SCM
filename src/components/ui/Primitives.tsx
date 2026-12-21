import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, FileWarning, HelpCircle, Info, Loader2, X } from 'lucide-react';
import {
  formatProvenanceDescription,
  formatProvenanceLabel,
  formatStatusLabel,
} from '../../lib/format.ts';

export type ProvenanceType =
  | 'REAL_PUBLIC'
  | 'CASE_REFERENCE'
  | 'SYNTHETIC'
  | 'INDUSTRY_CONTEXT'
  | 'OPERATIONAL'
  | 'USER_INPUT'
  | 'LIVE_OPERATIONAL'
  | string;

export interface InfoTooltipProps {
  content: React.ReactNode;
  title?: string;
  label?: string;
  icon?: 'info' | 'help';
  placement?: 'top' | 'bottom';
  className?: string;
}

export function InfoTooltip({
  content,
  title,
  label = 'Informasi tambahan',
  icon = 'info',
  placement = 'top',
  className = '',
}: InfoTooltipProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hovered || focused || pinned;
  const [coords, setCoords] = useState<{ top: number; left: number; actualPlacement: 'top' | 'bottom' }>({
    top: 0,
    left: 0,
    actualPlacement: placement,
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipId = useId();

  const closeAll = useCallback(() => {
    setPinned(false);
    setHovered(false);
    setFocused(false);
  }, []);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const tooltipWidth = 272;
    const margin = 12;
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    let actualPlacement: 'top' | 'bottom' = placement;
    if (placement === 'top' && spaceAbove < 110 && spaceBelow > spaceAbove) {
      actualPlacement = 'bottom';
    } else if (placement === 'bottom' && spaceBelow < 110 && spaceAbove > spaceBelow) {
      actualPlacement = 'top';
    }
    const rawLeft = rect.left + rect.width / 2;
    const clampedLeft = Math.max(
      margin + tooltipWidth / 2,
      Math.min(window.innerWidth - margin - tooltipWidth / 2, rawLeft)
    );
    const top = actualPlacement === 'top' ? rect.top - 8 : rect.bottom + 8;
    setCoords({ top, left: clampedLeft, actualPlacement });
  }, [placement]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAll();
    };
    const onPointerDown = (e: MouseEvent) => {
      if (triggerRef.current && !triggerRef.current.contains(e.target as Node)) {
        closeAll();
      }
    };
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, updatePosition, closeAll]);

  const IconComp = icon === 'help' ? HelpCircle : Info;

  return (
    <span className={`inline-flex items-center align-middle ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onClick={(e) => {
          e.stopPropagation();
          if (pinned) {
            closeAll();
          } else {
            setPinned(true);
          }
        }}
        className={`inline-flex items-center justify-center w-4 h-4 rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3270BC]/30 ${
          pinned ? 'text-[#3270BC]' : 'text-[#64748B] hover:text-[#3270BC]'
        }`}
      >
        <IconComp className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id={tooltipId}
            role="tooltip"
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              transform:
                coords.actualPlacement === 'top'
                  ? 'translate(-50%, -100%)'
                  : 'translate(-50%, 0)',
              zIndex: 70,
            }}
            className="pointer-events-none w-[272px] rounded-lg bg-[#0F172A] text-[#F8FAFC] px-3 py-2.5 text-[11px] leading-relaxed shadow-xl border border-white/10 font-normal text-left whitespace-normal"
          >
            {title && <div className="font-semibold text-white mb-0.5">{title}</div>}
            <div className="text-[#CBD5E1]">{content}</div>
          </div>,
          document.body
        )}
    </span>
  );
}

export function ProvenanceBadge({
  status,
  withTooltip = false,
}: {
  status: ProvenanceType;
  withTooltip?: boolean;
}) {
  const toneMap: Record<string, string> = {
    REAL_PUBLIC: 'text-[#1E4D8C]',
    CASE_REFERENCE: 'text-[#4338CA]',
    SYNTHETIC: 'text-[#92400E]',
    INDUSTRY_CONTEXT: 'text-[#475569]',
    OPERATIONAL: 'text-[#15803D]',
    USER_INPUT: 'text-[#15803D]',
    LIVE_OPERATIONAL: 'text-[#15803D]',
  };
  const upper = (status || '').toUpperCase();
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium ${toneMap[upper] || 'text-[#64748B]'}`}>
      <span>{formatProvenanceLabel(status)}</span>
      {withTooltip && (
        <InfoTooltip
          title={formatProvenanceLabel(status)}
          content={formatProvenanceDescription(status)}
          label={`Info sumber: ${formatProvenanceLabel(status)}`}
        />
      )}
    </span>
  );
}

export function ProvenanceTag({
  status,
  description,
}: {
  status: ProvenanceType;
  description?: string;
}) {
  const upper = (status || '').toUpperCase();
  const pillMap: Record<string, string> = {
    REAL_PUBLIC: 'bg-[#EFF6FF] text-[#1E4D8C] border-[#BFDBFE]',
    CASE_REFERENCE: 'bg-[#EEF2FF] text-[#4338CA] border-[#C7D2FE]',
    SYNTHETIC: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
    INDUSTRY_CONTEXT: 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]',
    OPERATIONAL: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
    USER_INPUT: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
    LIVE_OPERATIONAL: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  };
  const label = formatProvenanceLabel(status);
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium ${
        pillMap[upper] || 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]'
      }`}
    >
      <span>{label}</span>
      <InfoTooltip
        title={label}
        content={description || formatProvenanceDescription(status)}
        label={`Penjelasan ${label}`}
      />
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const upper = (status || '').toUpperCase();
  let cls = 'text-[#475569]';
  if (
    [
      'APPROVED',
      'REVIEWED',
      'RELEASED',
      'RELEASED_TO_PRODUCTION',
      'CONVERTED_TO_PO',
      'ALLOCATED',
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
      'PARTIALLY_CONVERTED',
      'PARTIALLY_ALLOCATED',
      'PARTIAL_GRN',
      'ON_ORDER',
      'ASSIGNED',
      'RESERVED',
      'READY',
      'GENERATED',
      'STAGED',
      'VALIDATED',
      'QUEUED',
      'RUNNING',
      'WARNING',
      'BELOW_ROP',
      'PLANNED',
      'SENT',
      'REVISION_REQUESTED',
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
      'DEAD_LETTER',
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
  help,
  helpTitle,
  action,
  provenance,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  help?: React.ReactNode;
  helpTitle?: string;
  action?: React.ReactNode;
  provenance?: ProvenanceType;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white border border-[#E2E8F0] rounded-xl ${className}`}>
      {(title || action || provenance) && (
        <div className="px-5 py-3.5 border-b border-[#EEF2F6] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {title && (
                <h3 className="text-[14px] font-display font-semibold tracking-[-0.01em] text-[#0F172A]">
                  {title}
                </h3>
              )}
              {help && <InfoTooltip title={helpTitle || title} content={help} />}
              {provenance && (
                <>
                  <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                  <ProvenanceBadge status={provenance} withTooltip />
                </>
              )}
            </div>
            {subtitle && <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{subtitle}</p>}
          </div>
          {action && <div className="flex items-center gap-2 flex-wrap sm:shrink-0">{action}</div>}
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
  help,
  provenance,
  tone = 'neutral',
}: {
  label: string;
  value: string | number;
  meta?: string;
  help?: React.ReactNode;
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
    <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-xs font-medium text-[#64748B] inline-flex items-center gap-1.5">
          <span>{label}</span>
          {help && <InfoTooltip title={label} content={help} />}
        </span>
      </div>
      <div className={`text-2xl font-display font-bold tabular-nums tracking-[-0.02em] ${accentMap[tone]}`}>
        {value}
      </div>
      {(meta || provenance) && (
        <p className="text-xs text-[#64748B] mt-1.5 flex items-center gap-1.5 flex-wrap">
          {meta && <span>{meta}</span>}
          {meta && provenance && <span aria-hidden="true">·</span>}
          {provenance && <ProvenanceBadge status={provenance} withTooltip />}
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
  title,
  'aria-label': ariaLabel,
}: {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'amber';
  size?: 'sm' | 'md';
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  title?: string;
  'aria-label'?: string;
}) {
  const sizeCls = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2 text-sm';
  const varCls: Record<string, string> = {
    primary: 'bg-[#3270BC] text-white hover:bg-[#2B62A8] border border-transparent',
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
      title={title}
      aria-label={ariaLabel}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${sizeCls} ${varCls[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function PageHeader({
  title,
  subtitle,
  help,
  provenance,
  actions,
}: {
  title: string;
  subtitle?: string;
  help?: React.ReactNode;
  provenance?: ProvenanceType;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
      <div className="max-w-3xl">
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-xl sm:text-2xl font-display font-bold tracking-[-0.02em] text-[#0F172A] text-balance">
            {title}
          </h1>
          {help && <InfoTooltip title={title} content={help} />}
          {provenance && <ProvenanceTag status={provenance} />}
        </div>
        {subtitle && (
          <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap sm:shrink-0">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="py-9 px-4 text-center border border-dashed border-[#CBD5E1] rounded-xl bg-[#F8FAFC]">
      <FileWarning className="w-6 h-6 text-[#64748B] mx-auto mb-2" />
      <p className="text-sm font-semibold text-[#0F172A]">{title}</p>
      {description && <p className="text-xs text-[#64748B] mt-1 max-w-md mx-auto">{description}</p>}
    </div>
  );
}

export function LoadingState({ label = 'Memuat data...' }: { label?: string }) {
  return (
    <div className="py-12 flex items-center justify-center gap-2.5 text-sm text-[#475569]">
      <Loader2 className="w-4 h-4 animate-spin text-[#3270BC]" />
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
    <div className={`px-4 py-2.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 mb-4 ${styles[tone]}`}>
      <div className="flex items-center gap-2">
        {tone === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="p-0.5 hover:opacity-75 cursor-pointer" aria-label="Tutup pemberitahuan">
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
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Depends on `open` only: parents pass a new onClose on every keystroke,
  // and re-running this would pull focus out of the field being typed in.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () =>
      Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)'
        ) ?? []
      );
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
      if (e.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panelRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="bg-white border border-[#E2E8F0] rounded-xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto focus:outline-none"
      >
        <div className="px-5 py-3.5 border-b border-[#EEF2F6] flex items-center justify-between gap-3">
          <h2 id={titleId} className="text-sm sm:text-base font-display font-semibold text-[#0F172A]">{title}</h2>
          <button type="button" onClick={onClose} className="text-[#64748B] hover:text-[#0F172A] p-1 cursor-pointer" aria-label="Tutup dialog">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
