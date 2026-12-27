import { describe, expect, it } from 'vitest';
import { nextRentDue } from './money';
import type { MyCharge } from './types';

describe('nextRentDue', () => {
  it('advances dueDate by 6 months and reports coveredMonths = 6 when a 6-month rent charge is paid', () => {
    const today = new Date();
    const joinIso = today.toISOString().slice(0, 10);
    const charges: MyCharge[] = [
      {
        id: 'c1',
        description: `Rent — 6 Months (Joining: ${joinIso})`,
        charge_type: 'rent',
        due_date: joinIso,
        amount: 42000,
        paid_amount: 42000,
        balance: 0,
        status: 'paid',
      },
    ];
    const res = nextRentDue(charges, 7000);
    expect(res.coveredMonths).toBe(6);
    expect(res.amount).toBe(7000);
    expect(res.billed).toBe(false);
    expect(res.dueDate > joinIso).toBe(true);
  });

  it('uses monthly 1st/5th fallback with coveredMonths = 1 for standard 1-month paid rent', () => {
    const today = new Date();
    const joinIso = today.toISOString().slice(0, 10);
    const charges: MyCharge[] = [
      {
        id: 'c1',
        description: `Rent — 1st Month (Joining: ${joinIso})`,
        charge_type: 'rent',
        due_date: joinIso,
        amount: 7000,
        paid_amount: 7000,
        balance: 0,
        status: 'paid',
      },
    ];
    const res = nextRentDue(charges, 7000);
    expect(res.coveredMonths).toBe(1);
    expect(res.amount).toBe(7000);
    expect(res.billed).toBe(false);
  });

  it('advances next due date when an advance balance covers extra months', () => {
    const paid1Month: MyCharge = {
      id: 'c2',
      description: 'Rent 17 Dec – 16 Jan 2027',
      charge_type: 'rent',
      due_date: '2026-12-17',
      amount: 7000,
      paid_amount: 7000,
      balance: 0,
      status: 'paid',
    };
    const res = nextRentDue([paid1Month], 7000, '2026-12-17', 35000);
    expect(res.dueDate).toBe('2027-06-17');
    expect(res.amount).toBe(7000);
    expect(res.coveredMonths).toBe(6);
  });
});
