/**
 * Checkout confirmation: releases the bed immediately, records any deposit refund and shows
 * the remaining dues. Payment and admission history are kept; the resident loses portal access.
 * Offers WhatsApp checkout & deposit settlement dispatch to resident.
 */
import { useState } from 'react';
import { useMutation } from '../../../lib/hooks';
import { inr, isoDate } from '../../../lib/format';
import { Confirm, ErrorBanner, Field, Input } from '../../../components/ui';
import { checkoutResident } from '../api';
import { WhatsAppShareModal } from '../../../components/WhatsAppShareModal';
import { buildCheckoutWhatsAppMessage } from '../../../lib/whatsapp';

export interface CheckoutBedTarget {
  admission_id: string | null;
  resident_name: string | null;
  phone?: string | null;
  resident_code?: string | null;
  room_number?: string | null;
}

export function CheckoutDialog({
  bed,
  buildingName,
  onClose,
  onDone,
}: {
  /** The occupied bed to release; null hides the dialog. */
  bed: CheckoutBedTarget | null;
  buildingName?: string;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const [date, setDate] = useState(isoDate());
  const [reason, setReason] = useState('');
  const [refund, setRefund] = useState('0');

  const [whatsappShare, setWhatsappShare] = useState<{
    open: boolean;
    message: string;
    name: string;
    phone?: string | null;
    code?: string | null;
    room?: string | null;
    doneText: string;
  } | null>(null);

  const m = useMutation(() =>
    checkoutResident({ admissionId: bed!.admission_id, date, reason: reason || null, depositRefund: Number(refund || 0) }),
  );

  return (
    <>
      <Confirm
        open={!!bed && !whatsappShare?.open}
        title={`Check out ${bed?.resident_name ?? ''}?`}
        danger
        confirmLabel="Complete checkout"
        busy={m.busy}
        body="The bed is released immediately. Payment and admission history are kept; the resident loses portal access."
        onClose={onClose}
        onConfirm={async () => {
          const r = await m.run();
          if (r) {
            const doneText = `Checked out. Outstanding dues: ${inr(r.outstanding)}`;
            const waMsg = buildCheckoutWhatsAppMessage({
              businessName: buildingName || 'ZIPCO PG & Living',
              residentName: bed?.resident_name || 'Resident',
              residentCode: bed?.resident_code,
              roomNumber: bed?.room_number,
              checkoutDate: date,
              depositRefund: Number(refund || 0),
              outstandingDues: Number(r.outstanding || 0),
            });

            setWhatsappShare({
              open: true,
              message: waMsg,
              name: bed?.resident_name || 'Resident',
              phone: bed?.phone,
              code: bed?.resident_code,
              room: bed?.room_number ? `Room ${bed.room_number}` : undefined,
              doneText,
            });
          }
        }}
      >
        <ErrorBanner error={m.error} />
        <Field label="Checkout date" required>
          {(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
        <Field label="Deposit refund (₹)" hint="Cannot exceed the deposit actually paid">
          {(id) => <Input id={id} type="number" min={0} value={refund} onChange={(e) => setRefund(e.target.value)} />}
        </Field>
        <Field label="Reason">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      </Confirm>

      {whatsappShare && (
        <WhatsAppShareModal
          open={whatsappShare.open}
          title="Checkout & Settlement Completed!"
          subtitle="Send formal deposit settlement and checkout confirmation via WhatsApp"
          recipientName={whatsappShare.name}
          recipientPhone={whatsappShare.phone}
          residentCode={whatsappShare.code}
          roomInfo={whatsappShare.room}
          defaultMessage={whatsappShare.message}
          onClose={() => {
            const text = whatsappShare.doneText;
            setWhatsappShare(null);
            onDone(text);
          }}
          onSent={(msg) => {
            const text = whatsappShare.doneText;
            setWhatsappShare(null);
            onDone(`${text} · ${msg}`);
          }}
        />
      )}
    </>
  );
}
