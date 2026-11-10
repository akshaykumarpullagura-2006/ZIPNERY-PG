/** Shared UI primitives: buttons, cards, form fields, badges, tables, drawers, dialogs and loading/error states. */
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode,
  type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, Clock, Inbox, Loader2, Lock, X, XCircle, CircleDot, PauseCircle } from 'lucide-react';
import type { ApiError } from '../lib/api';
import { cx } from '../lib/cx';
import { label } from '../lib/format';

// ------------------------------------------------------------------ Button
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'kitchen';
export function Button({ variant = 'primary', size = 'md', busy, className, children, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md'; busy?: boolean }) {
  const v = {
    primary: 'bg-[#343B2B] text-white hover:bg-[#252A1F] shadow-[0_1px_2px_rgba(52,59,43,0.15)] disabled:opacity-50 active:scale-[0.99]',
    secondary: 'bg-white text-[#1F1A16] border border-[#ECE5DA] hover:bg-[#FAF8F5] shadow-[0_1px_2px_rgba(0,0,0,0.03)] disabled:text-[#A8A29E] active:scale-[0.99]',
    ghost: 'text-[#343B2B] hover:bg-[#F5F0E8] disabled:text-[#A8A29E]',
    danger: 'bg-white text-[#991B1B] border border-[#FECACA] hover:bg-[#FEF2F2] disabled:opacity-50 active:scale-[0.99]',
    success: 'bg-[#166534] text-white hover:bg-[#14532D] shadow-[0_1px_2px_rgba(22,101,52,0.15)] disabled:opacity-50 active:scale-[0.99]',
    kitchen: 'bg-[#343B2B] text-white hover:bg-[#252A1F] shadow-[0_1px_2px_rgba(52,59,43,0.15)] disabled:opacity-50 active:scale-[0.99]',
  }[variant];
  return (
    <button
      {...p}
      disabled={p.disabled || busy}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-all cursor-pointer',
        'disabled:cursor-not-allowed whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#343B2B]/20 focus-visible:ring-offset-1',
        size === 'sm' ? 'h-8 px-2.5 text-[12.5px]' : 'h-9 px-3.5 text-[13.5px]',
        v,
        className,
      )}
    >
      {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

// ------------------------------------------------------------------ Card
export function Card({ title, action, children, className, pad = true }:
  { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('bg-white border border-[#ECE5DA] rounded-xl shadow-[0_1px_3px_rgba(48,39,31,0.03)]', className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[#F0EBE1]">
          <h2 className="text-[14.5px] font-semibold text-[#1F1A16] tracking-tight">{title}</h2>
          {action}
        </header>
      )}
      <div className={cx(pad && 'px-5 pb-5', !title && !action && pad && 'pt-5')}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions, crumbs }:
  { title: string; subtitle?: ReactNode; actions?: ReactNode; crumbs?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div className="min-w-0">
        {crumbs && <div className="text-[12px] font-medium text-[#77736B] mb-1 flex items-center gap-1.5">{crumbs}</div>}
        <h1 className="text-2xl font-bold tracking-tight text-[#1F1A16]">{title}</h1>
        {subtitle && <p className="text-[13px] text-[#77736B] mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({ icon, label: l, value, hint, tone = 'brand', onClick, active }: {
  icon?: ReactNode;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'brand' | 'ok' | 'warn' | 'bad' | 'info';
  onClick?: () => void;
  active?: boolean;
}) {
  const t = {
    brand: 'bg-[#EBF0E6] text-[#343B2B]',
    ok: 'bg-[#F0FDF4] text-[#166534]',
    warn: 'bg-[#FFFBEB] text-[#92400E]',
    bad: 'bg-[#FEF2F2] text-[#991B1B]',
    info: 'bg-[#F0F9FF] text-[#0369A1]',
  }[tone];
  const Comp = onClick ? 'button' : 'div';
  return (
    <Comp
      onClick={onClick}
      type={onClick ? 'button' : undefined}
      aria-pressed={active}
      className={cx(
        'text-left bg-white border border-[#ECE5DA] rounded-xl p-4 flex gap-3.5 items-start min-w-0 shadow-[0_1px_3px_rgba(48,39,31,0.03)] transition-all relative group',
        onClick && 'hover:border-[#CAD7BF] hover:shadow-[0_4px_12px_rgba(0,0,0,0.05)] active:scale-[0.985] cursor-pointer touch-manipulation select-none',
        active && 'ring-2 ring-[#4C2365] border-[#4C2365]/30 bg-[#FAF7FC] shadow-[0_2px_10px_rgba(76,35,101,0.08)]'
      )}
    >
      {icon && <span className={cx('size-9 shrink-0 rounded-lg grid place-items-center', t)}>{icon}</span>}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#77736B] truncate">{l}</div>
          {onClick && (
            <ChevronRight className="size-3.5 text-[#A8A29E] opacity-40 group-hover:opacity-100 group-hover:translate-x-0.5 group-active:translate-x-1 transition-all shrink-0" />
          )}
        </div>
        <div className="text-2xl font-bold tabular mt-0.5 text-[#1F1A16] font-mono tracking-tight">{value}</div>
        {hint && <div className="text-[12px] text-[#77736B] mt-0.5 flex items-center gap-1">{hint}</div>}
      </div>
    </Comp>
  );
}

// ------------------------------------------------------------------ Status badges (text + icon, never color alone)
const TONE: Record<string, string> = {
  ok: 'bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]',
  warn: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
  bad: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
  info: 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]',
  neutral: 'bg-[#F5F0E8] text-[#52473D] border-[#ECE5DA]',
  brand: 'bg-[#EBF0E6] text-[#343B2B] border-[#CAD7BF]',
};
/** Maps every status value used in the database to a badge tone. Unknown statuses render neutral. */
const STATUS_TONE: Record<string, string> = {
  active: 'ok', approved: 'ok', paid: 'ok', completed: 'ok', resolved: 'ok', confirmed: 'ok', present: 'ok',
  published: 'ok', verified: 'ok', in_stock: 'ok',
  pending: 'warn', pending_review: 'warn', pending_approval: 'warn', submitted: 'warn', partially_paid: 'warn',
  on_hold: 'warn', late: 'warn', half_day: 'warn', invited: 'warn', awaiting_resident: 'warn', medium: 'warn',
  changes_requested: 'warn', low_stock: 'warn', on_leave: 'warn',
  in_progress: 'info', assigned: 'info', trialing: 'info',
  open: 'bad', unpaid: 'bad', overdue: 'bad', rejected: 'bad', absent: 'bad', critical: 'bad', suspended: 'bad',
  high: 'bad', blocked: 'bad', out_of_stock: 'bad',
  reversed: 'neutral', cancelled: 'neutral', checked_out: 'neutral', closed: 'neutral', revoked: 'neutral',
  waived: 'neutral', leave: 'neutral', off_day: 'neutral', low: 'neutral', archived: 'neutral', inactive: 'neutral',
};
const ICON: Record<string, ReactNode> = {
  ok: <CheckCircle2 className="size-3" aria-hidden />, warn: <Clock className="size-3" aria-hidden />,
  bad: <AlertTriangle className="size-3" aria-hidden />, info: <CircleDot className="size-3" aria-hidden />,
  neutral: <PauseCircle className="size-3" aria-hidden />, brand: null,
};
export function Badge({ status, children, tone }: { status?: string; children?: ReactNode; tone?: keyof typeof TONE }) {
  const t = tone ?? STATUS_TONE[status ?? ''] ?? 'neutral';
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap', TONE[t])}>
      {ICON[t]}{children ?? label(status)}
    </span>
  );
}

// ------------------------------------------------------------------ Form fields
export function Field({ label: l, error, hint, children, required, className }:
  { label: string; error?: string | null; hint?: string; children: (id: string) => ReactNode; required?: boolean; className?: string }) {
  const id = useId();
  return (
    <div className={cx('flex flex-col gap-1.5 min-w-0', className)}>
      <label htmlFor={id} className="text-[12.5px] font-semibold text-[#30271F] tracking-tight">{l}{required && <span className="text-[#991B1B]"> *</span>}</label>
      {children(id)}
      {error ? <p className="text-[12px] text-[#991B1B]" role="alert">{error}</p> : hint ? <p className="text-[12px] text-[#77736B]">{hint}</p> : null}
    </div>
  );
}
const baseInputCls = [
  'h-9 rounded-lg border border-[#ECE5DA] bg-white px-3 text-[13px] text-[#1F1A16] placeholder:text-[#9CA3AF]',
  'shadow-[0_1px_2px_rgba(0,0,0,0.02)] focus:border-[#343B2B] focus:outline-none focus:ring-2 focus:ring-[#343B2B]/10 disabled:bg-[#FAF8F5] disabled:text-[#9CA3AF] transition-all',
].join(' ');

export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => {
  const hasWidth = className && /\b(w-|max-w-|min-w-|flex-1)\b/.test(className);
  return <input {...p} className={cx(baseInputCls, !hasWidth && 'w-full', className)} />;
};

export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => {
  const hasWidth = className && /\b(w-|max-w-|min-w-|flex-1)\b/.test(className);
  return <select {...p} className={cx(baseInputCls, 'pr-8', !hasWidth && 'w-full', className)} />;
};

export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => {
  const hasWidth = className && /\b(w-|max-w-|min-w-|flex-1)\b/.test(className);
  return <textarea {...p} className={cx(baseInputCls, 'h-auto min-h-20 py-2.5', !hasWidth && 'w-full', className)} />;
};

export function ErrorBanner({ error }: { error: ApiError | string | null | undefined }) {
  if (!error) return null;
  const msg = typeof error === 'string' ? error : error.message;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-bad/20 bg-bad-bg px-3 py-2 text-[13px] text-bad">
      <XCircle className="size-4 mt-0.5 shrink-0" aria-hidden /><span>{msg}</span>
    </div>
  );
}

// ------------------------------------------------------------------ States
export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2 py-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="h-9 rounded-lg bg-subtle animate-pulse" />)}
    </div>
  );
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-10 px-4">
      <Inbox className="size-8 text-muted mb-2" aria-hidden />
      <p className="font-medium text-ink">{title}</p>
      {children && <p className="text-[13px] text-muted mt-1 max-w-sm">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
export function LoadError({ error, retry }: { error: ApiError; retry?: () => void }) {
  if (error.code === 'FORBIDDEN' || error.code === 'NOT_FOUND') {
    return (
      <div className="flex flex-col items-center text-center py-10">
        <Lock className="size-8 text-muted mb-2" aria-hidden />
        <p className="font-medium">Not available</p>
        <p className="text-[13px] text-muted mt-1">{error.message}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center text-center py-10">
      <AlertTriangle className="size-8 text-bad mb-2" aria-hidden />
      <p className="font-medium">Couldn’t load this</p>
      <p className="text-[13px] text-muted mt-1">{error.message}</p>
      {retry && <Button variant="secondary" size="sm" className="mt-3" onClick={retry}>Try again</Button>}
    </div>
  );
}
/** Renders loading / error / content for a useAsync result. */
export function Async<T>({ state, children, rows }:
  { state: { data: T | null; error: ApiError | null; loading: boolean; reload: () => void }; children: (d: T) => ReactNode; rows?: number }) {
  if (state.error) return <LoadError error={state.error} retry={state.reload} />;
  if (state.data === null) return <Loading rows={rows} />;
  return <>{children(state.data)}</>;
}

// ------------------------------------------------------------------ Table
export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode }) {
  return (
    <div className="overflow-x-auto -mx-5">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="bg-[#FAF8F5] border-y border-[#ECE5DA] text-left text-[11px] font-bold uppercase tracking-wider text-[#77736B]">
            {head.map((h, i) => (
              <th key={i} className="px-5 py-3 font-semibold whitespace-nowrap first:pl-5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#ECE5DA]">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}
export const Td = ({ children, className }: { children?: ReactNode; className?: string }) =>
  <td className={cx('px-5 py-3.5 align-middle text-[#1F1A16]', className)}>{children}</td>;

// ------------------------------------------------------------------ Tabs
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 border-b border-[#ECE5DA] overflow-x-auto overflow-y-hidden mb-4">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            'px-3.5 py-2.5 text-[13px] font-medium border-b-2 -mb-px whitespace-nowrap cursor-pointer transition-colors',
            value === t.id
              ? 'border-[#343B2B] text-[#343B2B] font-semibold'
              : 'border-transparent text-[#77736B] hover:text-[#1F1A16] hover:border-[#CAD7BF]'
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ Drawer (right side; full screen on mobile)
export function Drawer({ open, onClose, title, children, footer, wide }:
  { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;

    // Focus the first interactive element in the drawer body, fallback to close button
    const contentInput = ref.current?.querySelector<HTMLElement>(
      '.overflow-y-auto input:not([type="hidden"]):not([disabled]), .overflow-y-auto select:not([disabled]), .overflow-y-auto textarea:not([disabled])'
    );
    if (contentInput) {
      contentInput.focus();
    } else {
      ref.current?.querySelector<HTMLElement>('button, input, select, textarea')?.focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={cx(
          'relative h-full w-full bg-white shadow-2xl flex flex-col border-l border-[#ECE5DA] transition-all',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-md'
        )}
      >
        <header className="flex items-center justify-between px-6 h-14 border-b border-[#ECE5DA] shrink-0 bg-white">
          <h2 className="font-semibold text-[15px] text-[#1F1A16]">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-[#77736B] hover:text-[#1F1A16] hover:bg-[#FAF8F5] cursor-pointer transition-colors"
          >
            <X className="size-5" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-6 space-y-4">{children}</div>
        {footer && <footer className="px-6 py-3.5 border-t border-[#ECE5DA] bg-[#FAF8F5]/80 flex justify-end gap-2 shrink-0">{footer}</footer>}
      </div>
    </div>
  );
}

export function Confirm({ open, title, body, confirmLabel = 'Confirm', danger, busy, onConfirm, onClose, children }:
  { open: boolean; title: string; body: ReactNode; confirmLabel?: string; danger?: boolean; busy?: boolean;
    onConfirm: () => void; onClose: () => void; children?: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        className="relative bg-white rounded-xl shadow-2xl border border-[#ECE5DA] w-full max-w-md p-6"
      >
        <h2 className="font-semibold text-base text-[#1F1A16]">{title}</h2>
        <div className="text-[13px] text-[#77736B] mt-2 leading-relaxed">{body}</div>
        {children && <div className="mt-3 space-y-3">{children}</div>}
        <div className="flex justify-end gap-2 mt-6">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      className="inline-grid place-items-center rounded-full bg-[#EBF0E6] text-[#343B2B] font-bold shrink-0 border border-[#CAD7BF]"
    >
      {ini}
    </span>
  );
}

/** Simple toast via a fixed region. */
export function Toast({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => { if (message) { const t = setTimeout(onDone, 3500); return () => clearTimeout(t); } }, [message, onDone]);
  if (!message) return null;
  return (
    <div
      role="status"
      className={cx(
        'fixed bottom-5 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2.5',
        'rounded-xl bg-[#1F1A16] text-white px-4 py-2.5 text-[13px] font-medium shadow-2xl border border-white/10',
      )}
    >
      <CheckCircle2 className="size-4 text-[#86EFAC]" aria-hidden />{message}
    </div>
  );
}
