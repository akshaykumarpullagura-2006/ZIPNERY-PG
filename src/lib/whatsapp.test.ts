import { describe, expect, it } from 'vitest';
import {
  cleanWhatsAppPhone,
  getWhatsAppUrl,
  buildWelcomeWhatsAppMessage,
  buildPaymentReceiptWhatsAppMessage,
  buildRentReminderWhatsAppMessage,
  buildRoomTransferWhatsAppMessage,
  buildCheckoutWhatsAppMessage,
  buildCredentialsWhatsAppMessage,
} from './whatsapp';

describe('whatsapp utility', () => {
  describe('cleanWhatsAppPhone', () => {
    it('prepends 91 to 10-digit Indian numbers', () => {
      expect(cleanWhatsAppPhone('9876543210')).toBe('919876543210');
      expect(cleanWhatsAppPhone('+91 98765 43210')).toBe('919876543210');
      expect(cleanWhatsAppPhone('98765-43210')).toBe('919876543210');
    });

    it('strips leading 0 from 11-digit numbers and prepends 91', () => {
      expect(cleanWhatsAppPhone('09876543210')).toBe('919876543210');
    });

    it('handles already-prefixed numbers', () => {
      expect(cleanWhatsAppPhone('+919876543210')).toBe('919876543210');
    });

    it('handles empty or null inputs', () => {
      expect(cleanWhatsAppPhone(null)).toBe('');
      expect(cleanWhatsAppPhone('')).toBe('');
    });
  });

  describe('getWhatsAppUrl', () => {
    it('formats wa.me link with clean phone and encoded message', () => {
      const url = getWhatsAppUrl('9876543210', 'Hello World');
      expect(url).toBe('https://wa.me/919876543210?text=Hello%20World');
    });

    it('creates generic wa.me link without phone if missing', () => {
      const url = getWhatsAppUrl('', 'Hello World');
      expect(url).toBe('https://wa.me/?text=Hello%20World');
    });
  });

  describe('message builders', () => {
    it('builds welcome message with stay and login details', () => {
      const msg = buildWelcomeWhatsAppMessage({
        businessName: 'Sunshine PG',
        residentName: 'Arun Kumar',
        residentCode: 'RES-000001',
        phone: '9876543210',
        buildingName: 'Main Block',
        roomNumber: '102',
        bedLabel: 'B1',
        admissionDate: '2026-11-01',
        monthlyRent: 8000,
        securityDeposit: 16000,
        portalUrl: 'http://localhost:5000/resident',
        password: 'Pass1234!',
      });
      expect(msg).toContain('*Welcome to Sunshine PG!*');
      expect(msg).toContain('Arun Kumar (RES-000001)');
      expect(msg).toContain('Room 102 · Bed B1');
      expect(msg).toContain('₹8,000');
      expect(msg).toContain('http://localhost:5000/resident');
      expect(msg).toContain('Pass1234!');
    });

    it('builds payment receipt message with remaining balance and next due date', () => {
      const msg = buildPaymentReceiptWhatsAppMessage({
        businessName: 'Sunshine PG',
        residentName: 'Arun Kumar',
        residentCode: 'RES-000001',
        amount: 8000,
        paymentMethod: 'upi',
        receiptNumber: 'REC-1001',
        transactionReference: 'UPI1234567890',
        paidAt: '2026-11-10T10:00:00Z',
        remainingBalance: 0,
        nextDueDate: '2026-12-01',
        nextDueAmount: 8000,
      });
      expect(msg).toContain('*Payment Confirmation — Sunshine PG* 🧾');
      expect(msg).toContain('Amount Paid:* ₹8,000');
      expect(msg).toContain('Receipt Number:* #REC-1001');
      expect(msg).toContain('All dues fully cleared! 🎉');
      expect(msg).toContain('Next Rent Due Date');
    });

    it('builds rent reminder message', () => {
      const msg = buildRentReminderWhatsAppMessage({
        businessName: 'Sunshine PG',
        residentName: 'Arun Kumar',
        residentCode: 'RES-000001',
        roomNumber: '102',
        bedLabel: 'B1',
        totalDue: 8000,
        overdueAmount: 8000,
        oldestDueDate: '2026-11-05',
      });
      expect(msg).toContain('Overdue Rent Notice');
      expect(msg).toContain('Total Outstanding Due:* ₹8,000');
      expect(msg).toContain('Overdue Balance:* ₹8,000');
    });

    it('builds room transfer message', () => {
      const msg = buildRoomTransferWhatsAppMessage({
        businessName: 'Sunshine PG',
        residentName: 'Arun Kumar',
        oldRoom: '102',
        oldBed: 'B1',
        newRoom: '204',
        newBed: 'B2',
        monthlyRent: 9000,
      });
      expect(msg).toContain('Room Transfer Confirmation');
      expect(msg).toContain('Previous Allotment:* Room 102 · Bed B1');
      expect(msg).toContain('New Room Allotment:* Room 204 · Bed B2');
    });

    it('builds checkout settlement message', () => {
      const msg = buildCheckoutWhatsAppMessage({
        businessName: 'Sunshine PG',
        residentName: 'Arun Kumar',
        roomNumber: '102',
        depositRefund: 16000,
        outstandingDues: 0,
      });
      expect(msg).toContain('Checkout & Deposit Settlement');
      expect(msg).toContain('Security Deposit Refunded:* ₹16,000');
      expect(msg).toContain('All dues fully cleared');
    });

    it('builds credentials message', () => {
      const msg = buildCredentialsWhatsAppMessage({
        businessName: 'Sunshine PG',
        residentName: 'Arun Kumar',
        residentCode: 'RES-000001',
        phone: '9876543210',
        portalUrl: 'https://sunshine.zipnary.in/resident',
      });
      expect(msg).toContain('Resident Portal Access');
      expect(msg).toContain('Sunshine PG');
      expect(msg).toContain('RES-000001');
      expect(msg).toContain('https://sunshine.zipnary.in/resident');
    });
  });
});

