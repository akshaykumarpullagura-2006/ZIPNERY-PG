/** Printable payment receipt (browser print) and WhatsApp confirmation. */
import { MessageCircle, Printer } from 'lucide-react';
import { fmtDateTime, inr, label } from '../../../lib/format';
import { Button, Drawer } from '../../../components/ui';
import { buildPaymentReceiptWhatsAppMessage, openWhatsApp } from '../../../lib/whatsapp';
import { receiptNo } from '../receipt';
import type { Payment } from '../types';

export function ReceiptView({ p, building, tenant, onClose }: { p: Payment; building: string; tenant: string; onClose: () => void }) {
  const handleWhatsApp = () => {
    const text = buildPaymentReceiptWhatsAppMessage({
      businessName: tenant || building,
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

  const footer = (
    <div className="flex items-center justify-between w-full">
      <button
        onClick={handleWhatsApp}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#25D366] hover:bg-[#1EBE5D] text-white shadow-xs cursor-pointer transition-all active:scale-[0.98]"
      >
        <MessageCircle className="size-4" />
        <span>Send on WhatsApp</span>
      </button>

      <Button onClick={() => window.print()}>
        <Printer className="size-4" />
        Print
      </Button>
    </div>
  );
  return (
    <Drawer open onClose={onClose} title="Payment receipt" footer={footer}>
      <div id="receipt" className="rounded-xl border border-line p-5 text-[13px] space-y-3 print:border-0">
        <div className="flex justify-between">
          <div>
            <p className="font-semibold text-base">{tenant}</p>
            <p className="text-muted">{building}</p>
          </div>
          <div className="text-right">
            <p className="font-semibold">Receipt</p>
            <p className="tabular">{receiptNo(p.receipts)}</p>
          </div>
        </div>
        <hr className="border-line" />
        <dl className="grid grid-cols-2 gap-y-2">
          <dt className="text-muted">Received from</dt>
          <dd className="text-right font-medium">{p.residents.full_name}</dd>
          <dt className="text-muted">Amount</dt>
          <dd className="text-right font-semibold tabular">{inr(p.amount, true)}</dd>
          <dt className="text-muted">Method</dt>
          <dd className="text-right">{label(p.payment_method)}</dd>
          <dt className="text-muted">Reference</dt>
          <dd className="text-right">{p.transaction_reference ?? '—'}</dd>
          <dt className="text-muted">Date</dt>
          <dd className="text-right">{fmtDateTime(p.paid_at)}</dd>
          <dt className="text-muted">Status</dt>
          <dd className="text-right">{p.status === 'reversed' ? `Reversed — ${p.reversal_reason}` : 'Paid'}</dd>
        </dl>
      </div>
    </Drawer>
  );
}
