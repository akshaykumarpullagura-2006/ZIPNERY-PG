/**
 * Resident home: greeting hero, resident stay summary, 3-column dashboard grid
 * (Payment Overview, Quick Access 2x2, Important Notices), and 2-column bottom
 * section (Today's Menu, Community & Updates). Preserves all mobile responsiveness.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowLeftRight,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  MapPin,
  Megaphone,
  MessageSquareWarning,
  Receipt,
  Ticket,
  UtensilsCrossed,
  Vote,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { useAsync, useMutation } from '../../../lib/hooks';
import { fmtDate, fmtDateTime, inr, isoDate } from '../../../lib/format';
import { cx } from '../../../lib/cx';
import { Async, Avatar, Badge, Button, ErrorBanner, Input, Toast } from '../../../components/ui';
import { currentMealIndex, getActiveMeals, type MealMeta } from '../../kitchen/meals';
import {
  acceptRoomTransfer,
  getMyMealTimings,
  listLatestNotices,
  listMenuSummary,
  listMyCharges,
  listMyPayments,
  listMyRoomTransfers,
  rejectRoomTransfer,
} from '../api';
import { advanceBalance, nextRentDue, openCharges } from '../money';
import type { ResidentProfile } from '../types';
import { formatResidentCode } from '../../../lib/residentCode';
import { BrandHeader } from '../ui/Headers';
import { SideMenu } from '../ui/SideMenu';
import { PaySheet } from './PaySheet';

const QUICK_ACCESS: { icon: LucideIcon; label: string; to: string }[] = [
  { icon: Receipt, label: 'My Receipts', to: 'payments?tab=history' },
  { icon: MessageSquareWarning, label: 'Complaints', to: 'complaints' },
  { icon: Ticket, label: 'Visitor Pass', to: 'visitors' },
  { icon: Vote, label: 'Polls', to: 'community/polls' },
];

/** Current time in HH:MM, refreshed every 30s so meal carousel advances automatically. */
function useNowHHMM() {
  const [now, setNow] = useState(() => new Date().toTimeString().slice(0, 5));
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date().toTimeString().slice(0, 5)), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function timeGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'GOOD MORNING,';
  if (h < 17) return 'GOOD AFTERNOON,';
  return 'GOOD EVENING,';
}

export function ResHome({ p, onProfileChanged }: { p: ResidentProfile; onProfileChanged?: () => void }) {
  const nav = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pay, setPay] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const dues = useAsync(() => listMyCharges(), []);
  const payments = useAsync(() => listMyPayments(), []);
  const today = isoDate();
  const menu = useAsync(() => listMenuSummary(today), [today]);
  const mealTimings = useAsync(() => getMyMealTimings(), []);
  const notices = useAsync(() => listLatestNotices(), []);
  const transfers = useAsync(() => listMyRoomTransfers(), []);
  const acceptTransfer = useMutation((id: string) => acceptRoomTransfer(id));
  const rejectTransfer = useMutation((id: string, reason: string) => rejectRoomTransfer(id, reason));
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const pendingTransfers = (transfers.data ?? []).filter((t) => t.status === 'pending_acceptance');
  const charges = dues.data ?? [];
  const openFines = charges.filter(
    (c) => c.charge_type === 'late_fee' && Number(c.balance) > 0 && c.status !== 'waived' && c.status !== 'cancelled',
  );
  const totalFineAmount = openFines.reduce((s, c) => s + Number(c.balance), 0);
  const openList = openCharges(charges);
  const outstanding = openList.reduce((s, c) => s + Number(c.balance), 0);
  const advanceDue = openList
    .filter((c) => c.charge_type === 'deposit')
    .reduce((s, c) => s + Number(c.balance), 0);
  const advance = advanceBalance(payments.data ?? []);
  const next = nextRentDue(charges, p.monthly_rent, p.admission_date, advance);
  const menus = menu.data ?? [];
  const activeMeals = getActiveMeals(mealTimings.data);
  const nowHHMM = useNowHHMM();
  const mealIndex = currentMealIndex(activeMeals, menus, nowHHMM);
  const firstName = p.full_name.split(' ')[0];

  return (
    <>
      <SideMenu p={p} open={menuOpen} onClose={() => setMenuOpen(false)} />

      {/* Top Header */}
      <BrandHeader p={p} onMenu={() => setMenuOpen(true)} />

      {/* C. Welcome Hero Banner */}
      <section className="rounded-[20px] border border-[#EDE2D1] bg-[#FFFCF7] overflow-hidden shadow-[0_8px_24px_rgba(41,36,29,0.04)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-5 sm:p-6 lg:p-8 flex flex-col justify-center">
            <div className="flex items-center gap-3 flex-wrap">
              <p className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#D99A32]">
                {timeGreeting()}
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EDF5EF] border border-[#CBE2D1] px-2.5 py-0.5 text-[11px] font-semibold text-[#4E9B65]">
                <span className="size-1.5 rounded-full bg-[#4E9B65]" aria-hidden />
                Active Resident
              </span>
            </div>
            <h1 className="mt-2 text-[26px] lg:text-[32px] leading-tight font-bold text-[#29241D] tracking-tight">
              Hello, {firstName}!
            </h1>
            <p className="mt-1.5 text-[14px] lg:text-[15px] text-[#766D60]">
              Welcome back to <span className="font-medium text-[#29241D]">{p.business_name}</span>.
            </p>
          </div>

          <div className="lg:col-span-5 relative min-h-[150px] lg:min-h-[190px] overflow-hidden">
            <img
              src="/resident-assets/warm-residence-interior.png"
              alt={p.business_name}
              className="absolute inset-0 h-full w-full object-cover"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#FFFCF7] via-[#FFFCF7]/40 to-transparent"
              aria-hidden
            />
          </div>
        </div>
      </section>

      {/* D. Resident Information Card */}
      <section className="rounded-[20px] border border-[#EDE2D1] bg-[#FFFCF7] p-4 lg:px-6 lg:py-4 shadow-[0_6px_20px_rgba(41,36,29,0.035)]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="rounded-full ring-2 ring-[#EDE2D1] shrink-0">
              <Avatar name={p.full_name} size={44} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-[15px] font-bold text-[#29241D] truncate">
                  Room {p.room_number} · Bed {p.bed_label}
                </p>
                <span className="font-mono text-[11px] font-semibold text-[#29241D] bg-[#F8E7CA] px-2 py-0.5 rounded-md">
                  {formatResidentCode(p)}
                </span>
              </div>
              <p className="text-[12.5px] text-[#766D60] flex items-center gap-1 mt-0.5 truncate">
                <MapPin className="size-3.5 shrink-0 text-[#D99A32]" aria-hidden />
                {p.building_name}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between lg:justify-end gap-4 lg:gap-6 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#EDE2D1]">
            <div className="lg:border-l lg:border-[#EDE2D1] lg:pl-6">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#766D60]">Next Due Date</p>
              <p className="text-[14px] font-semibold text-[#29241D] mt-0.5 flex items-center gap-1.5">
                <CalendarDays className="size-3.5 text-[#D99A32]" aria-hidden />
                {fmtDate(next.dueDate)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => nav('profile')}
              className="rounded-[12px] border border-[#EDE2D1] bg-[#F7EFE2] hover:bg-[#F8E7CA] px-4 py-2 text-[13px] font-semibold text-[#29241D] transition-colors cursor-pointer shrink-0"
            >
              View Details
            </button>
          </div>
        </div>
      </section>

      {/* Pending Room Transfer / Swap Acceptance */}
      {pendingTransfers.map((t) => {
        const diff = Number(t.rent_difference || 0);
        return (
          <section
            key={t.id}
            className="rounded-[20px] border border-[#E9B65E] bg-[#FFFDF8] p-4 lg:p-6 shadow-[0_6px_20px_rgba(41,36,29,0.05)] space-y-4"
          >
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-start gap-3">
                <span className="size-10 rounded-[12px] bg-[#F8E7CA] text-[#B87D1E] grid place-items-center shrink-0">
                  <ArrowLeftRight className="size-5" aria-hidden />
                </span>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#9A6510] bg-[#F8E7CA] px-2.5 py-0.5 rounded-full">
                      {t.transfer_kind === 'swap' ? 'Bed Swap' : 'Room Transfer'}
                    </span>
                    <span className="text-[11px] font-medium text-[#766D60]">
                      Effective {t.swap_date ? fmtDate(t.swap_date) : fmtDateTime(t.created_at)}
                    </span>
                  </div>
                  <h2 className="text-[16px] font-bold text-[#29241D] mt-1">
                    Room &amp; Money Summary — Please Accept
                  </h2>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  variant="secondary"
                  disabled={acceptTransfer.busy || rejectTransfer.busy}
                  className="rounded-[12px] border border-[#EDE2D1] bg-[#FFFDF8] hover:bg-[#F7EFE2] text-[#766D60] px-3.5 py-2 text-[13px] font-semibold"
                  onClick={() => {
                    setRejectingId(rejectingId === t.id ? null : t.id);
                    setRejectReason('');
                  }}
                >
                  <XCircle className="size-4" aria-hidden />
                  Reject
                </Button>
                <Button
                  busy={acceptTransfer.busy}
                  disabled={rejectTransfer.busy}
                  className="resident-primary-button rounded-[12px] px-4 py-2 text-[13px] font-semibold"
                  onClick={async () => {
                    if (await acceptTransfer.run(t.id)) {
                      setToast('Room transfer & terms accepted');
                      transfers.reload();
                      dues.reload();
                      payments.reload();
                      onProfileChanged?.();
                    }
                  }}
                >
                  <CheckCircle2 className="size-4" aria-hidden />
                  Accept Transfer
                </Button>
              </div>
            </div>

            <ErrorBanner error={acceptTransfer.error || rejectTransfer.error} />

            {rejectingId === t.id && (
              <div className="rounded-[14px] border border-rose-200 bg-rose-50/70 p-3.5 space-y-2.5">
                <p className="text-[12.5px] font-semibold text-[#29241D]">
                  Reason for rejecting this transfer / swap
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    placeholder="e.g. Prefer staying in my current room / rent difference"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    className="flex-1 bg-white"
                  />
                  <div className="flex gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setRejectingId(null);
                        setRejectReason('');
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      busy={rejectTransfer.busy}
                      disabled={rejectReason.trim().length < 3}
                      onClick={async () => {
                        if (await rejectTransfer.run(t.id, rejectReason.trim())) {
                          setRejectingId(null);
                          setRejectReason('');
                          setToast('Transfer rejected — room & rent reverted');
                          transfers.reload();
                          dues.reload();
                          payments.reload();
                          onProfileChanged?.();
                        }
                      }}
                    >
                      Confirm Reject
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-[13px]">
              <div className="rounded-[14px] border border-[#EDE2D1] bg-[#FBF7EF] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#766D60]">Previous Place</p>
                <p className="font-semibold text-[#29241D] mt-1">
                  {t.from_building_name ? `${t.from_building_name} · ` : ''}Room {t.from_room_number || '—'} · Bed {t.from_bed_label || '—'}
                </p>
                <p className="text-[12px] text-[#766D60] mt-0.5 tabular">Rent: {inr(t.from_monthly_rent)}/mo</p>
              </div>
              <div className="rounded-[14px] border border-[#E9B65E] bg-[#F8E7CA]/35 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A6510]">New Place</p>
                <p className="font-semibold text-[#29241D] mt-1">
                  {t.to_building_name ? `${t.to_building_name} · ` : ''}Room {t.to_room_number || '—'} · Bed {t.to_bed_label || '—'}
                </p>
                <p className="text-[12px] text-[#29241D] font-medium mt-0.5 tabular">Rent: {inr(t.to_monthly_rent)}/mo</p>
              </div>
              <div className="rounded-[14px] border border-[#EDE2D1] bg-[#FBF7EF] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#766D60]">Already Paid</p>
                <p className="font-bold text-[#29241D] mt-1 tabular">{inr(t.amount_paid)}</p>
                <p className="text-[12px] text-[#766D60] mt-0.5">
                  {t.paid_until ? `Paid until ${fmtDate(t.paid_until)}` : `Deposit: ${inr(t.deposit_amount)}`}
                </p>
              </div>
              <div className="rounded-[14px] border border-[#EDE2D1] bg-[#FBF7EF] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#766D60]">Rent Change</p>
                <p className={cx('font-bold mt-1 tabular', diff > 0 ? 'text-[#D99A32]' : diff < 0 ? 'text-[#4E9B65]' : 'text-[#29241D]')}>
                  {diff === 0 ? 'No change' : `${diff > 0 ? `+${inr(diff)} Increased` : `-${inr(Math.abs(diff))} Decreased`}`}
                </p>
                <p className="text-[12px] text-[#766D60] mt-0.5">
                  {t.remaining_months > 1 ? `× ${t.remaining_months} remaining months` : 'Per month'}
                </p>
              </div>
              <div className="rounded-[14px] border border-[#EDE2D1] bg-[#FBF7EF] p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#766D60]">
                  {t.paid_until && diff > 0 ? 'Remaining Balance Due' : 'Next Due Amount'}
                </p>
                <p className="font-bold text-[#29241D] mt-1 tabular">{inr(t.next_due_amount || t.to_monthly_rent)}</p>
                <p className="text-[12px] text-[#4E9B65] mt-0.5">
                  {t.paid_until ? `Until ${fmtDate(t.paid_until)}` : 'Calculated from change'}
                </p>
              </div>
            </div>

            {t.notes && (
              <p className="text-[12.5px] text-[#766D60]">
                <span className="font-semibold text-[#29241D]">Note:</span> {t.notes}
              </p>
            )}
          </section>
        );
      })}

      {/* Management Fine Alert (if any) */}
      {openFines.length > 0 && (
        <section className="rounded-[20px] border border-[#E9B65E] bg-[#F8E7CA]/50 p-4 lg:px-6 shadow-xs">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-3 min-w-0">
              <span className="size-10 rounded-[12px] bg-[#D99A32] text-white grid place-items-center shrink-0">
                <AlertOctagon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#7e4e0c] bg-[#F8E7CA] px-2 py-0.5 rounded-full">
                    Fine Imposed
                  </span>
                  <span className="text-[12px] font-semibold text-[#29241D]">Action Required</span>
                </div>
                <p className="text-[15px] font-bold text-[#29241D] mt-1 truncate">
                  {openFines.length === 1 ? openFines[0].description : `${openFines.length} Penalties Imposed`}
                </p>
                <p className="text-[12.5px] text-[#766D60] mt-0.5">
                  Management fine: <span className="font-bold text-[#29241D] tabular">{inr(totalFineAmount, true)}</span>
                  {openFines[0]?.due_date ? ` · Due by ${fmtDate(openFines[0].due_date)}` : ''}
                </p>
              </div>
            </div>
            <Button
              className="shrink-0 bg-[#D99A32] hover:bg-[#B87D1E] text-white font-semibold text-[13px] px-4 py-2 rounded-[12px]"
              onClick={() => setPay(true)}
            >
              Pay Fine
            </Button>
          </div>
          {openFines.length > 1 && (
            <ul className="mt-3 pt-2.5 border-t border-[#EDE2D1] space-y-1.5 text-[12.5px]">
              {openFines.map((f) => (
                <li key={f.id} className="flex items-center justify-between text-[#766D60]">
                  <span className="truncate pr-2 font-medium">• {f.description}</span>
                  <span className="font-bold text-[#29241D] tabular shrink-0">{inr(f.balance, true)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* E. Dashboard Content Grid (3 Columns on Desktop) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {/* Column 1: Payment Overview */}
        <section className="rounded-[20px] border border-[#EDE2D1] bg-[#FFFCF7] p-5 lg:p-6 shadow-[0_6px_20px_rgba(41,36,29,0.04)] flex flex-col justify-between">
          <Async state={dues} rows={3}>
            {() => (
              <>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[16px] font-bold text-[#29241D]">Payment Overview</h2>
                    <button
                      type="button"
                      onClick={() => nav('payments')}
                      className="text-[12.5px] font-semibold text-[#D99A32] hover:text-[#B87D1E] cursor-pointer"
                    >
                      View All
                    </button>
                  </div>

                  <div className="mt-4">
                    <p className="text-[12px] font-medium text-[#766D60]">
                      {outstanding > 0 ? 'Total pending' : 'Current rent'}
                    </p>
                    <div className="flex items-baseline justify-between gap-2 mt-1">
                      <p className="text-[32px] font-bold text-[#29241D] tabular leading-none tracking-tight">
                        {outstanding > 0 ? inr(outstanding, true) : inr(next.amount)}
                      </p>
                      <span
                        className={cx(
                          'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                          outstanding > 0
                            ? 'bg-[#F8E7CA] text-[#9A6510]'
                            : 'bg-[#EDF5EF] text-[#4E9B65]',
                        )}
                      >
                        {outstanding > 0 ? 'Due Soon' : 'All Paid'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-[#EDE2D1] flex items-center justify-between text-[13px]">
                    <span className="text-[#766D60]">Rent</span>
                    <span className="font-semibold text-[#29241D] tabular">{inr(next.amount)}</span>
                  </div>
                  {advanceDue > 0 && (
                    <div className="mt-2 flex items-center justify-between text-[13px]">
                      <span className="text-[#766D60]">Advance / Deposit</span>
                      <span className="font-medium text-[#29241D] tabular">{inr(advanceDue, true)}</span>
                    </div>
                  )}
                  {advance > 0 && (
                    <div className="mt-2 flex items-center justify-between text-[13px]">
                      <span className="text-[#766D60]">Advance balance</span>
                      <span className="font-semibold text-[#4E9B65] tabular">{inr(advance, true)}</span>
                    </div>
                  )}
                  <div className="mt-2 flex items-center justify-between text-[13px]">
                    <span className="text-[#766D60]">{next.billed ? 'Due on' : 'Next bill due'}</span>
                    <span className="font-medium text-[#29241D]">{fmtDate(next.dueDate)}</span>
                  </div>
                </div>

                <Button
                  className="resident-primary-button w-full mt-5 rounded-[12px] py-2.5 font-semibold"
                  onClick={() => setPay(true)}
                >
                  Pay Now
                </Button>
              </>
            )}
          </Async>
        </section>

        {/* Column 2: Quick Access (2x2 Grid) */}
        <section className="rounded-[20px] border border-[#EDE2D1] bg-[#FFFCF7] p-5 lg:p-6 shadow-[0_6px_20px_rgba(41,36,29,0.04)] flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[16px] font-bold text-[#29241D]">Quick Access</h2>
            <span className="text-[11.5px] font-medium text-[#766D60]">Shortcuts</span>
          </div>
          <div className="grid grid-cols-2 gap-3 flex-1">
            {QUICK_ACCESS.map(({ icon: Icon, label, to }) => (
              <button
                key={label}
                type="button"
                onClick={() => nav(to)}
                className="rounded-[16px] border border-[#EDE2D1] bg-[#F7EFE2] hover:bg-[#F8E7CA] p-4 flex flex-col items-start justify-between gap-3 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_6px_16px_rgba(41,36,29,0.05)] cursor-pointer"
              >
                <span className="size-10 rounded-[12px] bg-[#FFFCF7] border border-[#EDE2D1] text-[#D99A32] grid place-items-center">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="text-[13.5px] font-semibold text-[#29241D] leading-tight">{label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Column 3: Important Notices */}
        <section className="rounded-[20px] border border-[#EDE2D1] bg-[#FFFCF7] p-5 lg:p-6 shadow-[0_6px_20px_rgba(41,36,29,0.04)] flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-[16px] font-bold text-[#29241D]">Important Notices</h2>
            <button
              type="button"
              onClick={() => nav('notices')}
              className="text-[12.5px] font-semibold text-[#D99A32] hover:text-[#B87D1E] cursor-pointer"
            >
              View All
            </button>
          </div>
          <div className="flex-1">
            <Async state={notices}>
              {(rows) =>
                rows.length === 0 ? (
                  <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center py-4">
                    <Megaphone className="size-6 text-[#D99A32]/60 mb-2" aria-hidden />
                    <p className="text-[13px] text-[#766D60]">No notices right now.</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-[#EDE2D1]">
                    {rows.slice(0, 4).map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => nav('notices')}
                          className="w-full py-3 flex items-start gap-3 text-left hover:bg-[#F7EFE2]/50 rounded-xl px-1.5 -mx-1.5 transition-colors cursor-pointer"
                        >
                          <span
                            className={cx(
                              'mt-1.5 size-2 rounded-full shrink-0',
                              n.category === 'important' ? 'bg-[#D99A32]' : 'bg-[#4E9B65]',
                            )}
                            aria-hidden
                          />
                          <span className="flex-1 min-w-0">
                            <span className="flex items-center gap-2">
                              <span className="text-[13.5px] font-semibold text-[#29241D] truncate">{n.title}</span>
                              {n.category === 'important' && <Badge status="high">Important</Badge>}
                            </span>
                            <span className="block text-[12px] text-[#766D60] mt-0.5">{fmtDateTime(n.published_at)}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              }
            </Async>
          </div>
        </section>
      </div>

      {/* F. Bottom Content Section (2 Columns on Desktop) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Left: Today's Menu */}
        <MenuCard initialIndex={mealIndex} meals={activeMeals} menus={menus} today={today} onOpen={() => nav('meals')} />

        {/* Right: Community & Updates */}
        <section
          role="button"
          tabIndex={0}
          onClick={() => nav('community')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              nav('community');
            }
          }}
          className="rounded-[20px] border border-[#EDE2D1] bg-[#FFFCF7] overflow-hidden shadow-[0_6px_20px_rgba(41,36,29,0.04)] flex flex-col justify-between group cursor-pointer transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(41,36,29,0.07)]"
        >
          <div className="relative h-44 sm:h-48 overflow-hidden">
            <img
              src="/owner-assets/lounge-promo.jpg"
              alt="PG Community lounge"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#29241D]/75 via-[#29241D]/20 to-transparent" aria-hidden />
            <div className="absolute top-3.5 left-4">
              <span className="inline-flex items-center rounded-full bg-[#FFFDF8]/90 backdrop-blur-xs px-3 py-1 text-[11px] font-semibold text-[#29241D]">
                Community & Updates
              </span>
            </div>
            <div className="absolute bottom-3.5 left-4 right-4 text-white">
              <p className="text-[19px] font-bold leading-snug">Join the PG Community</p>
            </div>
          </div>

          <div className="p-4 lg:px-5 lg:py-4 flex items-center justify-between gap-3 bg-[#FFFCF7]">
            <div>
              <p className="text-[13.5px] font-semibold text-[#29241D]">Connect • Share • Grow</p>
              <p className="text-[12px] text-[#766D60] mt-0.5">Building chats, polls, marketplace & events</p>
            </div>
            <span className="size-10 rounded-[12px] bg-[#F7EFE2] group-hover:bg-[#F8E7CA] text-[#29241D] grid place-items-center shrink-0 transition-colors">
              <ArrowRight className="size-4" aria-hidden />
            </span>
          </div>
        </section>
      </div>

      {pay && <PaySheet p={p} onClose={() => setPay(false)} />}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

interface MenuSummaryRow {
  meal_type: string;
  items: string;
  serving_start: string | null;
  serving_end: string | null;
}

function MenuCard({
  initialIndex,
  meals,
  menus,
  today,
  onOpen,
}: {
  initialIndex: number;
  meals: MealMeta[];
  menus: MenuSummaryRow[];
  today: string;
  onOpen: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(initialIndex);

  // Automatically jump to the meal matching the current time & owner-configured timings
  useEffect(() => {
    setActive(initialIndex);
    const el = trackRef.current;
    if (!el) return;
    el.scrollTo({ left: initialIndex * el.clientWidth, behavior: 'smooth' });
  }, [initialIndex, meals.length]);

  const goTo = (idx: number) => {
    const el = trackRef.current;
    if (el) el.scrollTo({ left: idx * el.clientWidth, behavior: 'smooth' });
    setActive(idx);
  };

  return (
    <section
      className="rounded-[20px] border border-[#EDE2D1] bg-[#FFFCF7] overflow-hidden shadow-[0_6px_20px_rgba(41,36,29,0.04)] flex flex-col justify-between group transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(41,36,29,0.07)]"
    >
      <div className="relative h-44 sm:h-48 overflow-hidden cursor-pointer" onClick={onOpen}>
        <img
          src="/resident-assets/today-menu-dinner.png"
          alt="Today's menu"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#29241D]/80 via-[#29241D]/25 to-transparent" aria-hidden />
        <div className="absolute top-3.5 left-4 right-4 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFFDF8]/90 backdrop-blur-xs px-3 py-1 text-[11px] font-semibold text-[#29241D]">
            <UtensilsCrossed className="size-3 text-[#D99A32]" aria-hidden />
            Today’s Menu
          </span>
          <span className="inline-flex items-center rounded-full bg-[#29241D]/65 backdrop-blur-xs px-2.5 py-1 text-[11px] font-medium text-white">
            {fmtDate(today)}
          </span>
        </div>
        <div className="absolute bottom-3.5 left-4 right-4 text-white flex items-end justify-between gap-3">
          <div>
            <p className="text-[19px] font-bold leading-snug">Tap to view full menu</p>
          </div>
          <span className="size-8 rounded-full bg-white/20 backdrop-blur-xs grid place-items-center shrink-0">
            <ChevronRight className="size-4 text-white" aria-hidden />
          </span>
        </div>
      </div>

      <div className="relative bg-[#FFFCF7]">
        <div
          ref={trackRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            if (!el.clientWidth) return;
            const idx = Math.round(el.scrollLeft / el.clientWidth);
            if (idx !== active && idx >= 0 && idx < meals.length) {
              setActive(idx);
            }
          }}
          className="flex overflow-x-auto snap-x snap-mandatory scroll-smooth resident-tablist"
        >
          {meals.map((m) => {
            const item = menus.find((x) => x.meal_type === m.id);
            const timeWindow = `${(item?.serving_start ?? m.start).slice(0, 5)} – ${(item?.serving_end ?? m.end).slice(0, 5)}`;
            return (
              <button
                key={m.id}
                type="button"
                onClick={onOpen}
                className="w-full shrink-0 snap-center p-4 lg:px-5 lg:py-4 pb-8 lg:pb-8 text-left cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#D99A32]">
                    {m.label} · {timeWindow}
                  </p>
                  <p className="text-[13px] text-[#766D60] truncate mt-1">
                    {item ? item.items : 'Tap to view today’s full meal schedule'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="absolute bottom-3 left-4 lg:left-5 flex items-center gap-1.5" role="tablist" aria-label="Today's meals">
          {meals.map((m, i) => (
            <button
              key={m.id}
              type="button"
              aria-label={`Show ${m.label}`}
              aria-selected={active === i}
              onClick={(e) => {
                e.stopPropagation();
                goTo(i);
              }}
              className={cx(
                'h-1.5 rounded-full transition-all cursor-pointer',
                active === i ? 'w-5 bg-[#D99A32]' : 'w-1.5 bg-[#EDE2D1] hover:bg-[#E9B65E]',
              )}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
