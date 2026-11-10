/** Payment history table with receipt, WhatsApp sharing, and (owner-only) reverse actions. */
import { MessageCircle, Printer, RotateCcw } from 'lucide-react';
import { fmtDate, inr, label } from '../../../lib/format';
import { Badge, Button, Table, Td } from '../../../components/ui';
import { receiptNo } from '../receipt';
import { buildPaymentReceiptWhatsAppMessage, openWhatsApp } from '../../../lib/whatsapp';
import type { Payment } from '../types';

export function PaymentHistoryTable({
  rows,
  canReverse,
  businessName,
  onReceipt,
  onReverse,
}: {
  rows: Payment[];
  /** Only owners may reverse; the server enforces this too. */
  canReverse: boolean;
  businessName?: string;
  onReceipt: (p: Payment) => void;
  onReverse: (p: Payment) => void;
}) {
  const handleWhatsApp = (p: Payment) => {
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

  return (
    <Table head={['Date', 'Resident', 'Amount', 'Method', 'Reference', 'Receipt', 'Status', '']}>
      {rows.map((p) => (
        <tr key={p.id} className="hover:bg-subtle/60">
          <Td>{fmtDate(p.paid_at)}</Td>
          <Td className="font-medium">
            <div className="flex flex-col">
              <span>{p.residents.full_name}</span>
              {p.residents.resident_code && (
                <span className="font-mono text-[10px] text-muted">{p.residents.resident_code}</span>
              )}
            </div>
          </Td>
          <Td className="tabular">{inr(p.amount, true)}</Td>
          <Td>{label(p.payment_method)}</Td>
          <Td className="text-muted">{p.transaction_reference ?? '—'}</Td>
          <Td className="tabular">{receiptNo(p.receipts)}</Td>
          <Td>
            <Badge status={p.status === 'confirmed' ? 'paid' : p.status}>{p.status === 'confirmed' ? 'Paid' : undefined}</Badge>
          </Td>
          <Td>
            <div className="flex gap-1 items-center">
              <Button variant="ghost" size="sm" onClick={() => onReceipt(p)} aria-label="View receipt" title="View & Print receipt">
                <Printer className="size-4" />
              </Button>
              <button
                type="button"
                onClick={() => handleWhatsApp(p)}
                aria-label="Send receipt via WhatsApp"
                title="Send receipt confirmation via WhatsApp"
                className="p-1.5 rounded-lg text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer transition-colors"
              >
                <MessageCircle className="size-4" />
              </button>
              {canReverse && p.status === 'confirmed' && (
                <Button variant="ghost" size="sm" onClick={() => onReverse(p)} aria-label="Reverse payment" title="Reverse payment">
                  <RotateCcw className="size-4" />
                </Button>
              )}
            </div>
          </Td>
        </tr>
      ))}
    </Table>
  );
}
