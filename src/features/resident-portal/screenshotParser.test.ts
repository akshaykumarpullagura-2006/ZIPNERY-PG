import { describe, expect, it } from 'vitest';
import { extractPaymentFieldsFromText } from './screenshotParser';

describe('extractPaymentFieldsFromText', () => {
  it('extracts amount, 12-digit UTR, and date from UPI payment screenshot text', () => {
    const sample = `
      Paid to YVR PG FOR BOYS
      ₹8,000.00
      Completed • 06 Dec 2026, 1:10 PM
      UPI Ref No: 434128956102
    `;
    const res = extractPaymentFieldsFromText(sample);
    expect(res.amount).toBe('8000');
    expect(res.reference).toBe('434128956102');
    expect(res.paidAt).toBe('2026-12-06');
  });

  it('extracts standalone 12-digit UTR and slash date', () => {
    const sample = 'Rs. 4500 paid on 06/12/2026 Ref 918273645512';
    const res = extractPaymentFieldsFromText(sample);
    expect(res.amount).toBe('4500');
    expect(res.reference).toBe('918273645512');
    expect(res.paidAt).toBe('2026-12-06');
  });

  it('extracts amount when OCR reads ₹ as # on dark-mode PhonePe screenshot', () => {
    const phonePeOcr = `
      Transaction Successful
      12:14 PM on 06 Dec 2026
      Received from
      7] Sathwik Nait Yasoda #100
      PhonePe Transaction ID
      T2612061214531454066841
      Credited to
      LIF « XXXXXX0700@sbi 100
      UTR: 020591706983
    `;
    const res = extractPaymentFieldsFromText(phonePeOcr);
    expect(res.amount).toBe('100');
    expect(res.reference).toBe('020591706983');
    expect(res.paidAt).toBe('2026-12-06');
    expect(res.method).toBe('upi');
  });
});
