/**
 * Resident payments: total outstanding with Pay Now, and tabs
 *   Overview       next rent, rent cycle, security deposit, advance balance, recent and upcoming payments
 *   Rent           rent charges
 *   Other Charges  every non-rent charge (deposit, setup fee, utilities, late fees…)
 *   History        every payment with its receipt; tap for details
 * The filter limits lists to a period.
 */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertOctagon, CheckCircle2, Clock, Download, ListFilter, RotateCcw } from 'lucide-react';
import { useAsync } from '../../../lib/hooks';
import { addDays, fmtDate, inr, isoDate, label } from '../../../lib/format';
import { cx } from '../../../lib/cx';
import { Async, Badge, Button, Drawer, Empty } from '../../../components/ui';
import { listMyCharges, listMyPayments, listMyPaymentSubmissions } from '../api';
import { advanceBalance, nextRentDue, openCharges, paymentTitle } from '../money';
import type { MyCharge, MyPayment, MyPaymentSubmission, ResidentProfile } from '../types';
import { TopBar } from '../ui/Headers';
import { downloadReceiptPdf } from '../receiptPdf';
import { PaySheet } from './PaySheet';

type Tab = 'overview' | 'rent' | 'other' | 'history';
const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'rent', label: 'Rent' },
  { id: 'other', label: 'Other Charges' },
  { id: 'history', label: 'History' },
];
const PERIODS = [
  { id: 'all', label: 'All time', days: null },
  { id: '90', label: 'Last 3 months', days: 90 },
  { id: '365', label: 'Last 12 months', days: 365 },
] as const;

export function ResPayments({ p }: { p: ResidentProfile }) {
  const [params, setParams] = useSearchParams();
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'overview') as Tab;
  const setTab = (t: Tab) => setParams(t === 'overview' ? {} : { tab: t }, { replace: true });
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['id']>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [pay, setPay] = useState(false);
  const [receipt, setReceipt] = useState<MyPayment | null>(null);
  const dues = useAsync(() => listMyCharges(), []);
  const pays = useAsync(() => listMyPayments(), []);
  const submissions = useAsync(() => listMyPaymentSubmissions(), []);
  const pendingOrRejected = (submissions.data ?? []).filter((s) => s.status !== 'approved');

  const since = PERIODS.find((x) => x.id === period)!.days;
  const from = since ? addDays(isoDate(), -since) : '';
  const charges = useMemo(() => (dues.data ?? []).filter((c) => !from || c.due_date >= from), [dues.data, from]);
  const payments = useMemo(() => (pays.data ?? []).filter((x) => !from || x.paid_at.slice(0, 10) >= from), [pays.data, from]);
  const allCharges = dues.data ?? [];
  const openFines = useMemo(
    () =>
      allCharges.filter(
        (c) => c.charge_type === 'late_fee' && Number(c.balance) > 0 && c.status !== 'waived' && c.status !== 'cancelled',
      ),
    [allCharges],
  );
  const fineCount = openFines.length;
  const totalFines = useMemo(() => openFines.reduce((s, c) => s + Number(c.balance), 0), [openFines]);
  const total = openCharges(allCharges).reduce((s, c) => s + Number(c.balance), 0);
  const advance = advanceBalance(pays.data ?? []);
  const next = nextRentDue(allCharges, p.monthly_rent, p.admission_date, advance);
  const upcoming = openCharges(allCharges).sort((a, b) => a.due_date.localeCompare(b.due_date));

  const tabs: { id: Tab; label: string; badge?: number }[] = useMemo(
    () => [
      { id: 'overview', label: 'Overview' },
      { id: 'rent', label: 'Rent' },
      { id: 'other', label: fineCount > 0 ? 'Fines & Other' : 'Other Charges', badge: fineCount },
      { id: 'history', label: 'History' },
    ],
    [fineCount],
  );

  const filterButton = (
    <div className="relative">
      <button
        onClick={() => setFilterOpen(!filterOpen)}
        aria-label="Filter by period"
        aria-expanded={filterOpen}
        className={cx('p-2 rounded-lg hover:bg-white cursor-pointer', period !== 'all' && 'text-brand-600')}
      >
        <ListFilter className="size-5" />
      </button>
      {filterOpen && (
        <ul className="absolute right-0 mt-1 w-44 bg-white border border-line rounded-xl shadow-lg z-30 p-1 text-[13px]">
          {PERIODS.map((x) => (
            <li key={x.id}>
              <button
                onClick={() => {
                  setPeriod(x.id);
                  setFilterOpen(false);
                }}
                className={cx(
                  'w-full text-left px-3 py-2 rounded-lg cursor-pointer',
                  period === x.id ? 'bg-brand-50 text-brand-700 font-medium' : 'hover:bg-subtle',
                )}
              >
                {x.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <>
      <TopBar title="Payments" action={filterButton} />

      <section className="resident-payments-hero -mt-4 lg:mt-0 -mx-4 lg:mx-0 px-4 lg:px-6 pt-6 pb-8 mb-4">
        <div className="relative z-10">
          <p className="resident-hero-eyebrow">Payments & receipts</p>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div>
              <p className="text-[13.5px] text-[#5C554B]">Total outstanding</p>
              <p className="text-[30px] font-bold text-[#30271F] tabular tracking-tight">{inr(total, true)}</p>
            </div>
            <Button className="resident-primary-button" onClick={() => setPay(true)}>Pay now</Button>
          </div>
          <p className="mt-2 text-[12.5px] text-[#77736B]">A clear record of every charge, payment and receipt.</p>
        </div>
      </section>

      {fineCount > 0 && (
        <section className="mb-4 rounded-xl border border-rose-200 bg-rose-50/95 p-3.5 flex items-start justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-3 min-w-0">
            <span className="size-9 rounded-lg bg-rose-600 text-white grid place-items-center shrink-0 shadow-xs">
              <AlertOctagon className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded border border-rose-300">
                  Penalty Notice
                </span>
                <span className="text-[13px] font-bold text-rose-950">
                  {fineCount === 1 ? '1 fine imposed' : `${fineCount} fines imposed`} ({inr(totalFines, true)} total)
                </span>
              </div>
              <p className="text-[12px] text-rose-900 mt-0.5 line-clamp-2">
                {openFines.map((f) => f.description).join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTab('other')}
            className="text-[12px] font-bold text-rose-700 hover:text-rose-900 underline shrink-0 cursor-pointer pt-0.5"
          >
            View Fines
          </button>
        </section>
      )}

      <div role="tablist" className="resident-tablist flex overflow-x-auto border-b border-[var(--resident-line)]">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              'resident-tab flex-1 px-2 py-2.5 text-[13px] whitespace-nowrap border-b-2 -mb-px cursor-pointer flex items-center justify-center gap-1.5',
              tab === t.id ? 'resident-tab--active font-medium' : '',
            )}
          >
            <span>{t.label}</span>
            {t.badge && t.badge > 0 ? (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-300">
                {t.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {period !== 'all' && (
        <p className="text-[12px] text-muted -mt-2">
          Showing {PERIODS.find((x) => x.id === period)!.label.toLowerCase()} ·{' '}
                  <button className="resident-link cursor-pointer" onClick={() => setPeriod('all')}>Clear</button>
        </p>
      )}

      {tab === 'overview' && (
        <Async state={pays} rows={4}>
          {() => (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Tile title="Next Rent Due" value={inr(next.amount)} hint={fmtDate(next.dueDate)} />
                <Tile
                  title="Rent Cycle"
                  value={next.coveredMonths > 1 ? `${next.coveredMonths} Months` : 'Monthly'}
                  hint={
                    next.coveredMonths > 1
                      ? next.billed
                        ? `${next.coveredMonths}-month joining rent`
                        : `Prepaid until ${fmtDate(next.dueDate)}`
                      : 'Billed monthly from your joining date'
                  }
                />
                <Tile title="Security Deposit" value={inr(p.security_deposit)} hint="Refundable" />
                <Tile title="Advance Balance" value={inr(advance)} hint={advance > 0 ? 'Applied to your next dues' : 'No advance'} />
              </div>
              {pendingOrRejected.length > 0 && <SubmissionList rows={pendingOrRejected} />}
              <section className="resident-card rounded-2xl p-4">
                <div className="flex items-center justify-between mb-1">
                  <h2 className="text-[15px] font-semibold">Recent Payments</h2>
                  <button onClick={() => setTab('history')} className="resident-link text-[13px] font-medium cursor-pointer">
                    View all
                  </button>
                </div>
                {payments.length === 0 ? (
                  <p className="text-[13px] text-muted py-2">No payments yet.</p>
                ) : (
                  <PaymentList rows={payments.slice(0, 4)} onOpen={setReceipt} />
                )}
              </section>
              <section className="resident-card rounded-2xl p-4">
                <h2 className="text-[15px] font-semibold mb-1">Upcoming Payments</h2>
                {upcoming.length === 0 ? (
                  <p className="text-[13px] text-muted py-2">Nothing due right now.</p>
                ) : (
                  <ChargeList rows={upcoming} />
                )}
              </section>
            </>
          )}
        </Async>
      )}

      {(tab === 'rent' || tab === 'other') && (
        <Async state={dues}>
          {() => {
            const rows = charges.filter((c) => (tab === 'rent' ? c.charge_type === 'rent' : c.charge_type !== 'rent'));
            return rows.length === 0 ? (
              <Empty title={tab === 'rent' ? 'No rent charges' : 'No other charges'} />
            ) : (
              <section className="resident-card rounded-2xl px-4">
                <ChargeList rows={rows} showType={tab === 'other'} />
              </section>
            );
          }}
        </Async>
      )}

      {tab === 'history' && (
        <Async state={pays}>
          {() => (
            <div className="space-y-4">
              {pendingOrRejected.length > 0 && <SubmissionList rows={pendingOrRejected} />}
              {payments.length === 0 ? (
                <Empty title="No approved payments yet" />
              ) : (
                <section className="resident-card rounded-2xl px-4">
                  <PaymentList rows={payments} onOpen={setReceipt} />
                </section>
              )}
            </div>
          )}
        </Async>
      )}

      {pay && <PaySheet p={p} onClose={() => setPay(false)} onSubmitted={() => void submissions.reload()} />}
      {receipt && <ReceiptSheet payment={receipt} profile={p} onClose={() => setReceipt(null)} />}
    </>
  );
}

function Tile({ title, value, hint }: { title: string; value: string; hint: string }) {
  return (
    <div className="resident-payment-tile p-4">
      <p className="text-[12.5px] text-ink-2">{title}</p>
      <p className="text-[20px] font-bold text-brand-600 tabular mt-1">{value}</p>
      <p className="text-[12px] text-muted mt-0.5">{hint}</p>
    </div>
  );
}

function SubmissionList({ rows }: { rows: MyPaymentSubmission[] }) {
  return (
    <section className="resident-card rounded-2xl p-4 space-y-2">
      <h2 className="text-[15px] font-semibold">Payment Approvals</h2>
      <ul className="divide-y divide-line">
        {rows.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-[13px]">
            <span className="min-w-0">
              <span className="block font-medium truncate">
                {label(s.payment_method)}
                {s.transaction_reference ? ` · Ref: ${s.transaction_reference}` : ''}
              </span>
              <span className="text-[12px] text-muted">Submitted {fmtDate(s.paid_at)}</span>
              {s.status === 'rejected' && s.review_note && (
                <span className="block text-[11.5px] text-bad mt-0.5">{s.review_note}</span>
              )}
            </span>
            <span className="text-right shrink-0">
              <span className="block tabular font-semibold">{inr(s.amount, true)}</span>
              <span
                className={cx(
                  'inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full mt-0.5',
                  s.status === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-bad-bg text-bad',
                )}
              >
                {s.status === 'pending' ? 'Pending Approval' : 'Rejected'}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PaymentList({ rows, onOpen }: { rows: MyPayment[]; onOpen: (p: MyPayment) => void }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((x) => {
        const ok = x.status === 'confirmed';
        return (
          <li key={x.id}>
            <button onClick={() => onOpen(x)} className="w-full flex items-center gap-3 py-3 text-left cursor-pointer">
              {ok ? (
                <CheckCircle2 className="size-6 text-white fill-ok shrink-0" aria-hidden />
              ) : (
                <RotateCcw className="size-6 text-muted shrink-0" aria-hidden />
              )}
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-medium truncate">{paymentTitle(x)}</span>
                <span className="text-[12px] text-muted">{fmtDate(x.paid_at)}</span>
              </span>
              <span className="tabular text-[14px] font-medium">{inr(x.amount, true)}</span>
              <Badge status={ok ? 'paid' : x.status}>{ok ? 'Paid' : undefined}</Badge>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ChargeList({ rows, showType }: { rows: MyCharge[]; showType?: boolean }) {
  const today = isoDate();
  return (
    <ul className="divide-y divide-line">
      {rows.map((c) => {
        const isFine = c.charge_type === 'late_fee';
        const overdue = c.status !== 'paid' && c.status !== 'waived' && c.due_date < today;
        return (
          <li key={c.id} className={cx('flex items-center gap-3 py-3 transition-colors', isFine && 'bg-rose-50/40 -mx-4 px-4 rounded-xl')}>
            <span
              className={cx(
                'size-9 rounded-xl grid place-items-center shrink-0',
                isFine ? 'bg-rose-100 text-rose-600 border border-rose-200' : 'bg-bad-bg text-bad',
              )}
            >
              {isFine ? <AlertOctagon className="size-4.5" aria-hidden /> : <Clock className="size-4" aria-hidden />}
            </span>
            <span className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="block text-[14px] font-medium truncate">{c.description}</span>
                {isFine && (
                  <span className="text-[10px] font-bold uppercase tracking-wide bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded border border-rose-300">
                    Fine / Penalty
                  </span>
                )}
              </div>
              <span className="text-[12px] text-muted">
                {showType && !isFine ? `${label(c.charge_type)} · ` : ''}Due on {fmtDate(c.due_date)}
                {Number(c.paid_amount) > 0 && Number(c.balance) > 0 ? ` · ${inr(c.balance)} left` : ''}
              </span>
            </span>
            <span className="text-right">
              <span className={cx('block tabular text-[14px] font-medium', isFine && 'text-rose-700 font-bold')}>{inr(c.amount)}</span>
              {c.status === 'paid' || c.status === 'waived' ? (
                <Badge status={c.status} />
              ) : (
                <span className={cx('text-[12px] font-medium', isFine ? 'text-rose-600 font-semibold' : 'text-bad')}>
                  {isFine ? 'Fine Unpaid' : overdue ? 'Overdue' : 'Due'}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function ReceiptSheet({ payment: x, profile, onClose }: { payment: MyPayment; profile: ResidentProfile; onClose: () => void }) {
  const applied = x.payment_allocations.reduce((s, a) => s + Number(a.allocated_amount), 0);
  const business = profile.business_name || profile.building_name;
  const footer = (
    <div className="flex items-center justify-end gap-2 w-full">
      <Button variant="ghost" onClick={onClose}>Close</Button>
      <Button onClick={() => downloadReceiptPdf({ payment: x, profile })}>
        <Download className="size-4" aria-hidden />
        Download PDF
      </Button>
    </div>
  );
  return (
    <Drawer open onClose={onClose} title="Payment receipt" footer={footer}>
      <div className="rounded-xl border border-line p-4 text-[13px] space-y-3">
        <div className="flex justify-between">
          <span className="font-semibold">{business}</span>
          <span className="tabular">{x.receipts[0]?.receipt_number ?? '—'}</span>
        </div>
        <dl className="grid grid-cols-2 gap-y-2">
          <dt className="text-muted">Amount</dt>
          <dd className="text-right font-semibold tabular">{inr(x.amount, true)}</dd>
          <dt className="text-muted">Paid on</dt>
          <dd className="text-right">{fmtDate(x.paid_at)}</dd>
          <dt className="text-muted">Method</dt>
          <dd className="text-right">{label(x.payment_method)}</dd>
          <dt className="text-muted">Reference</dt>
          <dd className="text-right">{x.transaction_reference ?? '—'}</dd>
          <dt className="text-muted">Status</dt>
          <dd className="text-right">{x.status === 'confirmed' ? 'Paid' : label(x.status)}</dd>
        </dl>
        <div>
          <p className="text-muted mb-1">Applied to</p>
          <ul className="space-y-1">
            {x.payment_allocations.map((a, i) => (
              <li key={i} className="flex justify-between">
                <span>{a.rent_charges?.description ?? 'Charge'}</span>
                <span className="tabular">{inr(a.allocated_amount, true)}</span>
              </li>
            ))}
            {Number(x.amount) - applied > 0 && (
              <li className="flex justify-between">
                <span>Kept as advance</span>
                <span className="tabular">{inr(Number(x.amount) - applied, true)}</span>
              </li>
            )}
          </ul>
        </div>
      </div>
    </Drawer>
  );
}
