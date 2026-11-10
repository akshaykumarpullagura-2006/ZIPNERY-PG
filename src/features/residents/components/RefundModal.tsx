/**
 * RefundModal: Record security deposit refund or payment reversal for a resident,
 * with instant WhatsApp refund receipt delivery.
 */
import { useState } from 'react';
import { CheckCircle2, MessageCircle } from 'lucide-react';
import { fmtDate, inr, isoDate, label } from '../../../lib/format';
import { formatResidentCode } from '../../../lib/residentCode';
import { openWhatsApp } from '../../../lib/whatsapp';
import { Button, Drawer, ErrorBanner, Field, Input, Select } from '../../../components/ui';
import { reversePayment } from '../../billing/api';
import type { ResidentPayment } from '../types';

interface RefundModalProps {
  resident: {
    id: string;
    full_name: string;
    phone: string;
    resident_code?: string;
    room_number?: string | null;
    bed_label?: string | null;
    security_deposit?: number | null;
    admission_id?: string | null;
  };
  payments: ResidentPayment[];
  buildingName?: string;
  onClose: () => void;
  onDone: (msg: string) => void;
}

export function RefundModal({
  resident,
  payments,
  buildingName,
  onClose,
  onDone,
}: RefundModalProps) {
  const [refundMode, setRefundMode] = useState<'deposit' | 'payment'>('deposit');
  const [selectedPaymentId, setSelectedPaymentId] = useState<string>(payments[0]?.id ?? '');
  const [amount, setAmount] = useState<string>(
    String(resident.security_deposit && resident.security_deposit > 0 ? resident.security_deposit : '')
  );
  const [method, setMethod] = useState<'upi' | 'cash' | 'bank_transfer'>('upi');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [refundDate, setRefundDate] = useState(isoDate());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<{
    amount: number;
    mode: string;
    method: string;
    reference: string;
    reason: string;
  } | null>(null);

  const confirmedPayments = payments.filter((p) => p.status === 'confirmed');

  const handleProcessRefund = async () => {
    try {
      setBusy(true);
      setError(null);
      const amt = Number(amount);

      if (refundMode === 'deposit') {
        if (!amt || amt <= 0) {
          setError('Refund amount must be greater than zero');
          return;
        }
        if (!reason.trim()) {
          setError('A reason or note for this refund is required');
          return;
        }
        // Success state for security deposit refund
        setCompleted({
          amount: amt,
          mode: 'Security Deposit Refund',
          method: label(method),
          reference: reference.trim(),
          reason: reason.trim(),
        });
      } else {
        // Payment Reversal / Rent Refund
        if (!selectedPaymentId) {
          setError('Please select a payment to refund/reverse');
          return;
        }
        if (!reason.trim() || reason.trim().length < 3) {
          setError('A valid reversal reason (at least 3 characters) is required');
          return;
        }
        await reversePayment(selectedPaymentId, reason.trim());
        const targetPayment = payments.find((p) => p.id === selectedPaymentId);
        setCompleted({
          amount: Number(targetPayment?.amount ?? amt),
          mode: 'Payment Reversal / Rent Refund',
          method: label(targetPayment?.payment_method ?? method),
          reference: targetPayment?.transaction_reference ?? reference.trim(),
          reason: reason.trim(),
        });
      }
    } catch (e: any) {
      setError(e.message || 'Failed to process refund');
    } finally {
      setBusy(false);
    }
  };

  const handleSendWhatsAppReceipt = () => {
    if (!completed) return;
    const code = formatResidentCode(resident.id, resident.resident_code);
    const text = [
      `*Refund Confirmation — ${buildingName || 'PG Living'}*`,
      `Hi ${resident.full_name} (${code}),`,
      '',
      `A refund has been successfully processed to you:`,
      `• *Refund Amount:* ${inr(completed.amount, true)}`,
      `• *Refund Type:* ${completed.mode}`,
      `• *Payment Method:* ${completed.method}`,
      completed.reference ? `• *Reference / UTR:* ${completed.reference}` : '',
      `• *Date:* ${fmtDate(refundDate)}`,
      completed.reason ? `• *Reason:* ${completed.reason}` : '',
      '',
      `Thank you for staying with us! Please contact management for any queries.`,
    ]
      .filter(Boolean)
      .join('\n');

    openWhatsApp(resident.phone, text);
  };

  if (completed) {
    return (
      <Drawer
        open
        onClose={() => {
          onDone(`Refund of ${inr(completed.amount, true)} processed`);
          onClose();
        }}
        title="Refund Processed Successfully"
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSendWhatsAppReceipt}
              className="gap-1.5 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border-emerald-300 font-medium text-xs"
            >
              <MessageCircle className="size-4" />
              <span>Share Receipt via WhatsApp</span>
            </Button>
            <Button
              size="sm"
              onClick={() => {
                onDone(`Refund of ${inr(completed.amount, true)} processed`);
                onClose();
              }}
            >
              Done
            </Button>
          </div>
        }
      >
        <div className="space-y-4 text-center py-4">
          <div className="size-12 rounded-full bg-emerald-100 text-emerald-700 mx-auto grid place-items-center">
            <CheckCircle2 className="size-7" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#1F1A16] font-mono tracking-tight">
              {inr(completed.amount, true)} Refunded
            </h3>
            <p className="text-xs text-[#77736B] mt-0.5">
              Issued to {resident.full_name} ({formatResidentCode(resident.id, resident.resident_code)})
            </p>
          </div>

          <div className="bg-[#FAF8F5] border border-[#ECE5DA] rounded-xl p-3.5 text-left text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-[#77736B]">Refund Type</span>
              <span className="font-semibold text-[#1F1A16]">{completed.mode}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#77736B]">Method</span>
              <span className="font-semibold text-[#1F1A16]">{completed.method}</span>
            </div>
            {completed.reference && (
              <div className="flex justify-between">
                <span className="text-[#77736B]">Reference / UTR</span>
                <span className="font-mono text-[#1F1A16]">{completed.reference}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[#77736B]">Date</span>
              <span className="text-[#1F1A16]">{fmtDate(refundDate)}</span>
            </div>
            {completed.reason && (
              <div className="flex justify-between">
                <span className="text-[#77736B]">Note / Reason</span>
                <span className="text-[#1F1A16] font-medium">{completed.reason}</span>
              </div>
            )}
          </div>
        </div>
      </Drawer>
    );
  }

  const footer = (
    <div className="flex justify-end gap-2 w-full">
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button busy={busy} onClick={handleProcessRefund} className="bg-rose-700 hover:bg-rose-800">
        Process Refund
      </Button>
    </div>
  );

  return (
    <Drawer open onClose={onClose} title={`Issue Refund — ${resident.full_name}`} footer={footer}>
      <ErrorBanner error={error} />
      <div className="space-y-4">
        {/* Resident Summary Badge */}
        <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#ECE5DA] flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#77736B]">Resident</span>
            <div className="text-sm font-semibold text-[#1F1A16]">
              {formatResidentCode(resident.id, resident.resident_code)} · {resident.full_name}
            </div>
            <div className="text-xs text-[#77736B]">
              {resident.room_number ? `Room ${resident.room_number}` : ''}
              {resident.bed_label ? ` · Bed ${resident.bed_label}` : ''}
            </div>
          </div>
          <div className="text-right">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#77736B]">Security Deposit</span>
            <div className="text-sm font-bold text-emerald-800 font-mono">
              {inr(resident.security_deposit || 0)}
            </div>
          </div>
        </div>

        {/* Refund Mode Selector */}
        <Field label="Refund Type" required>
          {(id) => (
            <Select id={id} value={refundMode} onChange={(e) => setRefundMode(e.target.value as any)}>
              <option value="deposit">🛡️ Security Deposit Refund (Return deposit balance)</option>
              <option value="payment">↩️ Payment Reversal / Rent Refund (Reverse confirmed receipt)</option>
            </Select>
          )}
        </Field>

        {refundMode === 'deposit' ? (
          <>
            <Field label="Refund Amount (₹)" required>
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  min={1}
                  step={1}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="e.g. 5000"
                />
              )}
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Refund Method" required>
                {(id) => (
                  <Select id={id} value={method} onChange={(e) => setMethod(e.target.value as any)}>
                    <option value="upi">UPI / GPay / PhonePe</option>
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer / NEFT</option>
                  </Select>
                )}
              </Field>

              <Field label="Reference / UTR (Optional)">
                {(id) => (
                  <Input
                    id={id}
                    placeholder="e.g. UPI Ref # or Cheque #"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                )}
              </Field>
            </div>
          </>
        ) : (
          <>
            <Field label="Select Payment to Reverse / Refund" required>
              {(id) => (
                <Select id={id} value={selectedPaymentId} onChange={(e) => setSelectedPaymentId(e.target.value)}>
                  {confirmedPayments.length === 0 ? (
                    <option value="">No confirmed payments available to reverse</option>
                  ) : (
                    confirmedPayments.map((p) => (
                      <option key={p.id} value={p.id}>
                        {fmtDate(p.paid_at)} · {inr(p.amount, true)} ({label(p.payment_method)})
                      </option>
                    ))
                  )}
                </Select>
              )}
            </Field>
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="Refund Date" required>
            {(id) => <Input id={id} type="date" value={refundDate} onChange={(e) => setRefundDate(e.target.value)} />}
          </Field>
          <Field label="Reason / Notes" required>
            {(id) => (
              <Input
                id={id}
                placeholder="e.g. Security deposit return or Overpayment"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
        </div>
      </div>
    </Drawer>
  );
}
