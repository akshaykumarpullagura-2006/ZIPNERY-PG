/**
 * "Pay Now" sheet:
 *   1. Shows total outstanding & open dues.
 *   2. Displays the PG's payment QR code & UPI ID (if configured).
 *   3. Lets the resident upload a payment screenshot, auto-fetches payment details via OCR
 *      in browser memory, immediately discards the screenshot (never stored anywhere),
 *      and submits the extracted details for Owner/Manager approval without manual entry.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Copy, Loader2, QrCode, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { useAsync, useMutation } from '../../../lib/hooks';
import { fmtDate, inr, isoDate, label } from '../../../lib/format';
import { cx } from '../../../lib/cx';
import { Async, Badge, Button, Drawer, ErrorBanner } from '../../../components/ui';
import { listMyCharges, submitPaymentProof } from '../api';
import { openCharges } from '../money';
import { parsePaymentScreenshot, type ExtractedPaymentDetails } from '../screenshotParser';
import type { ResidentProfile } from '../types';
import { useResidentBase } from '../ui/nav';

export function PaySheet({
  p,
  onClose,
  onSubmitted,
}: {
  p: ResidentProfile;
  onClose: () => void;
  onSubmitted?: () => void;
}) {
  const nav = useNavigate();
  const base = useResidentBase();
  const dues = useAsync(() => listMyCharges(), []);
  const open = openCharges(dues.data ?? []).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const total = open.reduce((s, c) => s + Number(c.balance), 0);
  const today = isoDate();

  const [scanning, setScanning] = useState(false);
  const [extracted, setExtracted] = useState<ExtractedPaymentDetails | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    // Clear input immediately so the file reference is not retained.
    e.target.value = '';
    setLocalError(null);
    setExtracted(null);
    if (!f) return;

    if (f.size > 5 * 1024 * 1024) {
      setLocalError('Screenshot must be 5 MB or smaller.');
      return;
    }

    setScanning(true);
    try {
      const parsed = await parsePaymentScreenshot(f);
      if (!parsed.amount || Number(parsed.amount) <= 0) {
        setLocalError(
          'Could not read the paid amount from this screenshot. Please upload a clearer UPI/bank payment screenshot.',
        );
        return;
      }
      setExtracted(parsed);
    } catch {
      setLocalError('Failed to read payment screenshot. Please try another image.');
    } finally {
      setScanning(false);
    }
  };

  const m = useMutation(async () => {
    setLocalError(null);
    if (!extracted || !extracted.amount) {
      throw new Error('Please upload a valid payment screenshot first.');
    }
    const numAmount = Number(extracted.amount);
    if (!numAmount || numAmount <= 0) {
      throw new Error('Could not detect a valid payment amount from the screenshot.');
    }

    const paidIso = extracted.paidAt
      ? new Date(`${extracted.paidAt}T12:00:00`).toISOString()
      : new Date().toISOString();

    await submitPaymentProof({
      amount: numAmount,
      method: extracted.method,
      reference: extracted.reference,
      paidAt: paidIso,
      notes: null,
      screenshotPath: null,
      extracted: {
        amount: extracted.amount,
        reference: extracted.reference,
        paidAt: extracted.paidAt,
        method: extracted.method,
        detected: extracted.detected,
      },
    });
    setSubmitted(true);
    onSubmitted?.();
  });

  const copyUpi = () => {
    if (!p.payment_upi_id) return;
    void navigator.clipboard?.writeText(p.payment_upi_id);
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 1800);
  };

  const footer = submitted ? (
    <Button
      onClick={() => {
        onClose();
        nav(`${base}/payments`);
      }}
    >
      View Payment Status
    </Button>
  ) : (
    <div className="flex items-center justify-between gap-2 w-full">
      <Button variant="ghost" onClick={onClose}>
        Cancel
      </Button>
      <Button busy={m.busy} onClick={() => void m.run()} disabled={scanning || !extracted?.amount}>
        Submit for Approval
      </Button>
    </div>
  );

  return (
    <Drawer open onClose={onClose} title="Pay rent & dues" footer={footer}>
      {submitted ? (
        <div className="rounded-2xl border border-ok/30 bg-ok-bg/60 p-5 text-center space-y-2">
          <CheckCircle2 className="size-10 text-ok mx-auto" aria-hidden />
          <p className="text-[16px] font-bold text-ink">Payment Submitted for Approval</p>
          <p className="text-[13px] text-ink-2">
            Your payment details ({inr(Number(extracted?.amount ?? 0), true)}
            {extracted?.reference ? ` · Ref: ${extracted.reference}` : ''}) have been sent to {p.business_name}. Once
            the admin approves it, your receipt will appear under <strong>Payments → History</strong>.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-brand-50 p-4">
            <p className="text-[13px] text-ink-2">Total outstanding</p>
            <p className="text-[28px] font-bold text-brand-700 tabular">{inr(total, true)}</p>
            <p className="text-[12px] text-muted">Payable to {p.business_name}</p>
          </div>

          <Async state={dues} rows={2}>
            {() =>
              open.length === 0 ? (
                <p className="text-[13px] text-ok">
                  You have no pending dues. You can still submit an advance payment below if needed.
                </p>
              ) : (
                <ul className="divide-y divide-line text-[13px]">
                  {open.map((c) => {
                    const isFine = c.charge_type === 'late_fee';
                    return (
                      <li
                        key={c.id}
                        className={cx('flex items-center justify-between gap-3 py-2.5', isFine && 'bg-rose-50/70 -mx-2 px-2 rounded-lg')}
                      >
                        <span className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="block font-medium truncate">{c.description}</span>
                            {isFine && (
                              <span className="text-[9.5px] font-bold uppercase tracking-wider bg-rose-100 text-rose-700 px-1.5 py-0.2 rounded border border-rose-300">
                                Fine
                              </span>
                            )}
                          </div>
                          <span className="text-[12px] text-muted">Due {fmtDate(c.due_date)}</span>
                        </span>
                        <span className="text-right">
                          <span className={cx('block tabular font-semibold', isFine && 'text-rose-700 font-bold')}>
                            {inr(c.balance, true)}
                          </span>
                          {isFine ? (
                            <span className="text-[11px] font-semibold text-rose-600">Fine Due</span>
                          ) : c.due_date < today ? (
                            <Badge status="overdue" />
                          ) : (
                            <Badge status="unpaid">Due</Badge>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )
            }
          </Async>

          {/* Step 1: PG QR Code */}
          <div className="rounded-xl border border-line bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <QrCode className="size-4 text-brand-600" aria-hidden />
              <p className="text-[14px] font-semibold">1. Scan & Pay</p>
            </div>
            {p.payment_qr_url ? (
              <div className="flex flex-col items-center gap-2.5 py-1">
                <div className="rounded-xl border border-line bg-white p-2 shadow-xs">
                  <img
                    src={p.payment_qr_url}
                    alt={`${p.business_name} Payment QR`}
                    className="w-48 h-48 object-contain rounded-lg"
                  />
                </div>
                <p className="text-[12px] text-muted text-center">
                  Scan this QR code with any UPI app (GPay, PhonePe, Paytm) to pay {p.business_name}.
                </p>
              </div>
            ) : (
              <p className="text-[12.5px] text-muted rounded-lg bg-subtle/60 p-3">
                Payment QR code has not been uploaded by the PG yet. Pay via UPI/bank transfer and upload your
                payment screenshot below.
              </p>
            )}
            {p.payment_upi_id && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-subtle/70 px-3 py-2 text-[12.5px]">
                <span className="truncate">
                  <span className="text-muted">UPI ID: </span>
                  <strong className="font-mono">{p.payment_upi_id}</strong>
                </span>
                <button
                  type="button"
                  onClick={copyUpi}
                  className="inline-flex items-center gap-1 text-brand-600 font-semibold hover:underline cursor-pointer shrink-0"
                >
                  <Copy className="size-3.5" aria-hidden />
                  {copiedUpi ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </div>

          {/* Step 2: Upload Screenshot -> Auto-extract -> Discard image */}
          <div className="rounded-xl border border-line bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Upload className="size-4 text-brand-600" aria-hidden />
              <p className="text-[14px] font-semibold">2. Upload Payment Screenshot</p>
            </div>

            <label className="block cursor-pointer">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                disabled={scanning}
                onChange={(e) => void handleFileChange(e)}
              />
              <div className="rounded-xl border-2 border-dashed border-line hover:border-brand-400 transition-colors p-4 text-center">
                {scanning ? (
                  <div className="space-y-1.5 py-2">
                    <Loader2 className="size-6 text-brand-600 mx-auto animate-spin" aria-hidden />
                    <p className="text-[13px] font-medium">Reading details from screenshot…</p>
                    <p className="text-[11.5px] text-muted">Extracting amount, UTR & date</p>
                  </div>
                ) : extracted ? (
                  <div className="space-y-1">
                    <Sparkles className="size-6 text-ok mx-auto" aria-hidden />
                    <p className="text-[13px] font-semibold text-ok">Details fetched from screenshot</p>
                    <p className="text-[11.5px] text-muted">Tap to scan a different screenshot</p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Upload className="size-6 text-muted mx-auto" aria-hidden />
                    <p className="text-[13px] font-medium">Tap to upload payment screenshot</p>
                    <p className="text-[11.5px] text-muted">Details are auto-fetched and the image is not stored</p>
                  </div>
                )}
              </div>
            </label>

            {extracted && (
              <div className="space-y-2.5 rounded-xl border border-brand-200 bg-brand-50/40 p-3.5 text-[13px]">
                <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ok">
                  <ShieldCheck className="size-4 shrink-0" aria-hidden />
                  <span>Screenshot discarded after reading — not stored anywhere</span>
                </div>
                <dl className="grid grid-cols-2 gap-y-1.5 pt-1 border-t border-line/60">
                  <dt className="text-muted">Amount paid</dt>
                  <dd className="text-right font-bold tabular">{inr(Number(extracted.amount), true)}</dd>
                  <dt className="text-muted">Payment method</dt>
                  <dd className="text-right font-medium">{label(extracted.method)}</dd>
                  <dt className="text-muted">UTR / Transaction ID</dt>
                  <dd className="text-right font-mono">{extracted.reference || '—'}</dd>
                  <dt className="text-muted">Payment date</dt>
                  <dd className="text-right">{fmtDate(extracted.paidAt || today)}</dd>
                </dl>
              </div>
            )}
          </div>

          {(localError || m.error) && <ErrorBanner error={localError || m.error} />}
        </div>
      )}
    </Drawer>
  );
}
