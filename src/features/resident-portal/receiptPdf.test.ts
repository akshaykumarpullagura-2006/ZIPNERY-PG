import { describe, expect, it } from 'vitest';
import { buildReceiptPdf } from './receiptPdf';
import type { MyPayment } from './types';

describe('buildReceiptPdf', () => {
  it('generates a valid PDF 1.4 document with PG name and receipt number', () => {
    const payment: MyPayment = {
      id: 'p1',
      amount: 8000,
      payment_method: 'upi',
      paid_at: '2026-12-06T10:00:00Z',
      status: 'confirmed',
      transaction_reference: 'UTR123456',
      receipts: [{ receipt_number: 'RCP-000001' }],
      payment_allocations: [{ allocated_amount: 8000, rent_charges: { description: 'December 2026 Rent', charge_type: 'rent' } }],
    };

    const bytes = buildReceiptPdf({
      payment,
      profile: {
        business_name: 'YVR PG FOR BOYS',
        building_name: 'YVR PG',
        full_name: 'akshay',
        resident_code: 'RES-000001',
        room_number: '101',
        bed_label: '101-B1',
      },
    });

    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('YVR PG FOR BOYS');
    expect(text).toContain('RCP-000001');
    expect(text).toContain('December 2026 Rent');
  });
});
