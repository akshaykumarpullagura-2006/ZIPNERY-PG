import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  MessageCircle,
  Printer,
  Receipt as ReceiptIcon,
  Search,
  Wallet,
} from 'lucide-react';
import { fmtDate, inr, label } from '../../../lib/format';
import { Badge, Button, Drawer, Empty, Input } from '../../../components/ui';
import { receiptNo } from '../receipt';
import { buildPaymentReceiptWhatsAppMessage, openWhatsApp } from '../../../lib/whatsapp';
import type { Payment } from '../types';
import type { ResidentDues } from '../dues';

export type StatDetailType = 'collected' | 'outstanding' | 'overdue' | 'payments';

interface PaymentStatDetailDrawerProps {
  type: StatDetailType | null;
  onClose: () => void;
  collectedAmount: number;
  totalDueAmount: number;
  overdueAmount: number;
  totalConfirmedCount: number;
  duesRows: ResidentDues[];
  historyRows: Payment[];
  monthName: string;
  monthStart: string;
  businessName?: string;
  onCollectResident: (resident: { id: string; full_name: string; phone: string }) => void;
  onRemindResident: (resident: ResidentDues) => void;
  onViewReceipt: (payment: Payment) => void;
  onViewInTable: (tab: 'dues' | 'history', filter?: 'all' | 'overdue' | 'month') => void;
}

export function PaymentStatDetailDrawer({
  type,
  onClose,
  collectedAmount,
  totalDueAmount,
  overdueAmount,
  totalConfirmedCount,
  duesRows,
  historyRows,
  monthName,
  monthStart,
  businessName,
  onCollectResident,
  onRemindResident,
  onViewReceipt,
  onViewInTable,
}: PaymentStatDetailDrawerProps) {
  const [search, setSearch] = useState('');

  // 1. Filtered data depending on active type
  const thisMonthPayments = useMemo(() => {
    return historyRows
      .filter((p) => p.status === 'confirmed' && p.paid_at.slice(0, 10) >= monthStart)
      .filter(
        (p) =>
          !search ||
          p.residents.full_name.toLowerCase().includes(search.toLowerCase()) ||
          (p.transaction_reference && p.transaction_reference.toLowerCase().includes(search.toLowerCase())) ||
          receiptNo(p.receipts).toLowerCase().includes(search.toLowerCase())
      );
  }, [historyRows, monthStart, search]);

  const allPayments = useMemo(() => {
    return historyRows
      .filter((p) => p.status === 'confirmed')
      .filter(
        (p) =>
          !search ||
          p.residents.full_name.toLowerCase().includes(search.toLowerCase()) ||
          (p.transaction_reference && p.transaction_reference.toLowerCase().includes(search.toLowerCase())) ||
          receiptNo(p.receipts).toLowerCase().includes(search.toLowerCase())
      );
  }, [historyRows, search]);

  const outstandingResidents = useMemo(() => {
    return duesRows.filter(
      (r) =>
        !search ||
        r.name.toLowerCase().includes(search.toLowerCase()) ||
        r.phone.includes(search)
    );
  }, [duesRows, search]);

  const overdueResidents = useMemo(() => {
    return duesRows
      .filter((r) => r.overdue > 0)
      .filter(
        (r) =>
          !search ||
          r.name.toLowerCase().includes(search.toLowerCase()) ||
          r.phone.includes(search)
      );
  }, [duesRows, search]);

  if (!type) return null;

  const handleShareWhatsAppReceipt = (p: Payment) => {
    const text = buildPaymentReceiptWhatsAppMessage({
      businessName: businessName || 'PG Living',
      residentName: p.residents.full_name,
      residentCode: p.residents.resident_code,
      amount: p.amount,
      paymentMethod: p.payment_method,
      receiptNumber: receiptNo(p.receipts),
      transactionReference: p.transaction_reference,
      paidAt: p.paid_at,
    });
    openWhatsApp(p.residents.phone, text);
  };

  // Header configs per card type
  const titles = {
    collected: {
      title: 'Collected This Month',
      subtitle: `${inr(collectedAmount)} in ${monthName} · ${thisMonthPayments.length} receipts`,
      badgeTone: 'ok' as const,
      icon: <Wallet className="size-5 text-emerald-600" />,
    },
    outstanding: {
      title: 'Total Outstanding Dues',
      subtitle: `${inr(totalDueAmount)} across ${outstandingResidents.length} residents`,
      badgeTone: 'warn' as const,
      icon: <AlertCircle className="size-5 text-amber-600" />,
    },
    overdue: {
      title: 'Overdue Payments',
      subtitle: `${inr(overdueAmount)} overdue · ${overdueResidents.length} resident(s)`,
      badgeTone: 'bad' as const,
      icon: <AlertCircle className="size-5 text-rose-600" />,
    },
    payments: {
      title: 'Payments Recorded',
      subtitle: `${totalConfirmedCount} confirmed receipts`,
      badgeTone: 'info' as const,
      icon: <ReceiptIcon className="size-5 text-sky-600" />,
    },
  }[type];

  return (
    <Drawer
      open={true}
      onClose={onClose}
      wide
      title={
        <div className="flex items-center gap-3">
          <div className="size-8 rounded-lg bg-[#F5F0E8] border border-[#ECE5DA] grid place-items-center shrink-0">
            {titles.icon}
          </div>
          <div>
            <div className="font-semibold text-[15px] text-[#1F1A16] leading-snug">{titles.title}</div>
            <div className="text-xs text-[#77736B] font-normal">{titles.subtitle}</div>
          </div>
        </div>
      }
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          {type === 'collected' && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose();
                onViewInTable('history', 'month');
              }}
              className="gap-1.5 text-xs"
            >
              <span>View in Receipts Table</span>
              <ArrowRight className="size-3.5" />
            </Button>
          )}
          {type === 'outstanding' && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose();
                onViewInTable('dues', 'all');
              }}
              className="gap-1.5 text-xs"
            >
              <span>View in Dues Table</span>
              <ArrowRight className="size-3.5" />
            </Button>
          )}
          {type === 'overdue' && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose();
                onViewInTable('dues', 'overdue');
              }}
              className="gap-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border-rose-200 hover:bg-rose-100"
            >
              <span>Filter Main Table to Overdue</span>
              <ArrowRight className="size-3.5" />
            </Button>
          )}
          {type === 'payments' && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose();
                onViewInTable('history', 'all');
              }}
              className="gap-1.5 text-xs"
            >
              <span>View Full Payment History</span>
              <ArrowRight className="size-3.5" />
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onClose} className="text-xs ml-auto">
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Search input inside drawer */}
        <div className="relative">
          <Search className="size-4 text-[#A8A29E] absolute left-3 top-2.5" />
          <Input
            placeholder={
              type === 'collected' || type === 'payments'
                ? 'Search by resident name, reference or receipt #…'
                : 'Search by resident name or phone number…'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 text-xs sm:text-[13px] h-9"
          />
        </div>

        {/* 1. COLLECTED THIS MONTH */}
        {type === 'collected' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">Month Total</span>
                <div className="text-2xl font-bold font-mono text-emerald-900 tracking-tight">{inr(collectedAmount)}</div>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-white/80 border border-emerald-300 font-semibold text-emerald-800">
                {thisMonthPayments.length} Transactions
              </span>
            </div>

            {thisMonthPayments.length === 0 ? (
              <Empty title="No collections found">No confirmed payments match this filter for {monthName}.</Empty>
            ) : (
              <div className="space-y-2.5">
                {thisMonthPayments.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-xl border border-[#ECE5DA] bg-white hover:border-[#CAD7BF] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[#1F1A16]">{p.residents.full_name}</span>
                        {p.residents.resident_code && (
                          <span className="px-1.5 py-0.5 rounded font-mono text-[10px] bg-[#F5F0E8] text-[#77736B] border border-[#ECE5DA]">
                            {p.residents.resident_code}
                          </span>
                        )}
                        <Badge status="paid">{label(p.payment_method)}</Badge>
                      </div>
                      <div className="text-xs text-[#77736B] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{fmtDate(p.paid_at)}</span>
                        <span>·</span>
                        <span className="font-mono text-[11px] text-[#30271F] font-medium">{receiptNo(p.receipts)}</span>
                        {p.transaction_reference && (
                          <>
                            <span>·</span>
                            <span className="text-[11px]">Ref: {p.transaction_reference}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#ECE5DA]/60">
                      <div className="text-right">
                        <div className="text-base font-bold font-mono text-emerald-700 tracking-tight">
                          +{inr(p.amount, true)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onViewReceipt(p)}
                          className="h-8 px-2.5 text-xs gap-1"
                          title="View & Print Receipt"
                        >
                          <Printer className="size-3.5" />
                          <span>Receipt</span>
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleShareWhatsAppReceipt(p)}
                          className="h-8 px-2 text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200"
                          title="Share receipt via WhatsApp"
                        >
                          <MessageCircle className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 2. TOTAL OUTSTANDING */}
        {type === 'outstanding' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">Total Pending Dues</span>
                <div className="text-2xl font-bold font-mono text-amber-900 tracking-tight">{inr(totalDueAmount)}</div>
              </div>
              <div className="text-right text-xs">
                <div className="font-semibold text-amber-800">{outstandingResidents.length} Residents</div>
                {overdueAmount > 0 && (
                  <div className="text-rose-700 font-medium text-[11px] mt-0.5">
                    {inr(overdueAmount)} is overdue
                  </div>
                )}
              </div>
            </div>

            {outstandingResidents.length === 0 ? (
              <Empty title="No outstanding dues">All residents are completely paid up.</Empty>
            ) : (
              <div className="space-y-2.5">
                {outstandingResidents.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl border border-[#ECE5DA] bg-white hover:border-[#CAD7BF] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[#1F1A16]">{r.name}</span>
                        {r.overdue > 0 && <Badge status="overdue">{inr(r.overdue)} overdue</Badge>}
                      </div>
                      <div className="text-xs text-[#77736B] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{r.phone}</span>
                        <span>·</span>
                        <span>{r.count} open charge(s)</span>
                        <span>·</span>
                        <span>Oldest due: {fmtDate(r.oldest)}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#ECE5DA]/60">
                      <div className="text-right">
                        <div className="text-base font-bold font-mono text-[#1F1A16] tracking-tight">{inr(r.total)}</div>
                        <div className="text-[11px] text-[#77736B]">Total Due</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            onClose();
                            onCollectResident({ id: r.id, full_name: r.name, phone: r.phone });
                          }}
                          className="h-8 px-2.5 text-xs text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-200 font-medium"
                          title="Record payment for resident"
                        >
                          <Wallet className="size-3.5" />
                          <span>Collect</span>
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onRemindResident(r)}
                          className="h-8 px-2.5 text-xs text-amber-800 bg-amber-50 hover:bg-amber-100 border-amber-200 font-medium"
                          title="Send reminder via WhatsApp"
                        >
                          <MessageCircle className="size-3.5" />
                          <span>Remind</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. OVERDUE */}
        {type === 'overdue' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-800">Total Past Due</span>
                <div className="text-2xl font-bold font-mono text-rose-900 tracking-tight">{inr(overdueAmount)}</div>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-white/80 border border-rose-300 font-bold text-rose-800">
                {overdueResidents.length} Action Needed
              </span>
            </div>

            <p className="text-xs text-[#77736B] leading-relaxed">
              These residents have rent or fees that passed their calendar due date. Send an urgent WhatsApp notice or record their payment immediately.
            </p>

            {overdueResidents.length === 0 ? (
              <Empty title="No overdue balances">Zero residents have overdue charges.</Empty>
            ) : (
              <div className="space-y-2.5">
                {overdueResidents.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl border border-rose-200 bg-[#FFFDFD] hover:border-rose-300 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(239,68,68,0.04)]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[#1F1A16]">{r.name}</span>
                        <Badge status="overdue">Past Due</Badge>
                      </div>
                      <div className="text-xs text-[#77736B] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{r.phone}</span>
                        <span>·</span>
                        <span className="text-rose-700 font-medium">Due since {fmtDate(r.oldest)}</span>
                        <span>·</span>
                        <span>{r.count} open charge(s)</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#ECE5DA]/60">
                      <div className="text-right">
                        <div className="text-base font-bold font-mono text-rose-700 tracking-tight">{inr(r.overdue)}</div>
                        <div className="text-[11px] text-[#77736B]">of {inr(r.total)} total</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            onClose();
                            onCollectResident({ id: r.id, full_name: r.name, phone: r.phone });
                          }}
                          className="h-8 px-2.5 text-xs text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-200 font-medium"
                          title="Record payment for resident"
                        >
                          <Wallet className="size-3.5" />
                          <span>Collect</span>
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onRemindResident(r)}
                          className="h-8 px-2.5 text-xs text-rose-800 bg-rose-50 hover:bg-rose-100 border-rose-200 font-medium"
                          title="Send urgent overdue WhatsApp reminder"
                        >
                          <MessageCircle className="size-3.5" />
                          <span>Notice</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. PAYMENTS RECORDED */}
        {type === 'payments' && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-800">Total Confirmed</span>
                <div className="text-2xl font-bold font-mono text-sky-900 tracking-tight">{totalConfirmedCount}</div>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-white/80 border border-sky-300 font-semibold text-sky-800">
                All Time History
              </span>
            </div>

            {allPayments.length === 0 ? (
              <Empty title="No recorded payments">No payment transactions found.</Empty>
            ) : (
              <div className="space-y-2.5">
                {allPayments.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-xl border border-[#ECE5DA] bg-white hover:border-[#CAD7BF] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[#1F1A16]">{p.residents.full_name}</span>
                        {p.residents.resident_code && (
                          <span className="px-1.5 py-0.5 rounded font-mono text-[10px] bg-[#F5F0E8] text-[#77736B] border border-[#ECE5DA]">
                            {p.residents.resident_code}
                          </span>
                        )}
                        <Badge status="paid">{label(p.payment_method)}</Badge>
                      </div>
                      <div className="text-xs text-[#77736B] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{fmtDate(p.paid_at)}</span>
                        <span>·</span>
                        <span className="font-mono text-[11px] text-[#30271F] font-medium">{receiptNo(p.receipts)}</span>
                        {p.transaction_reference && (
                          <>
                            <span>·</span>
                            <span className="text-[11px]">Ref: {p.transaction_reference}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#ECE5DA]/60">
                      <div className="text-right">
                        <div className="text-base font-bold font-mono text-[#1F1A16] tracking-tight">
                          {inr(p.amount, true)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onViewReceipt(p)}
                          className="h-8 px-2.5 text-xs gap-1"
                          title="View & Print Receipt"
                        >
                          <Printer className="size-3.5" />
                          <span>Receipt</span>
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleShareWhatsAppReceipt(p)}
                          className="h-8 px-2 text-xs text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200"
                          title="Share receipt via WhatsApp"
                        >
                          <MessageCircle className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
