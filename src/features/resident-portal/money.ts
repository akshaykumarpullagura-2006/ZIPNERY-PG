/** Resident money helpers: open charges, next rent due, rent cycle, advance balance and payment titles. */
import { addDays, isoDate } from '../../lib/format';
import type { MyCharge, MyPayment } from './types';

/** Charges that still have a balance. */
export const openCharges = (charges: MyCharge[]) => charges.filter((c) => ['unpaid', 'partially_paid'].includes(c.status));

function addMonthsIso(dateIso: string, months: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const target = new Date(y, m - 1 + months, d);
  // Clamp end-of-month overflow (e.g. Jan 31 + 1 month -> Feb 28/29)
  if (target.getMonth() !== ((m - 1 + months) % 12 + 12) % 12) {
    target.setDate(0);
  }
  return isoDate(target);
}

function extractMonthsFromRentCharge(c: MyCharge, monthlyRent: number): number {
  const match = c.description?.match(/(\d+)\s+months?/i);
  if (match) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n >= 1) return n;
  }
  if (monthlyRent > 0 && Number(c.amount) > monthlyRent) {
    const ratio = Number(c.amount) / monthlyRent;
    if (Math.abs(ratio - Math.round(ratio)) < 0.01 && Math.round(ratio) > 1) {
      return Math.round(ratio);
    }
  }
  return 1;
}

/**
 * The next rent the resident has to pay: the oldest open rent charge if there is one; otherwise
 * calculates the next monthly due date from the resident's joining anniversary (or latest paid rent).
 */
export function nextRentDue(
  charges: MyCharge[],
  monthlyRent: number,
  admissionDate?: string | null,
  advanceAmount = 0,
): { amount: number; dueDate: string; billed: boolean; coveredMonths: number } {
  const open = openCharges(charges)
    .filter((c) => c.charge_type === 'rent')
    .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  if (open) {
    return {
      amount: Number(open.balance),
      dueDate: open.due_date,
      billed: true,
      coveredMonths: extractMonthsFromRentCharge(open, monthlyRent),
    };
  }

  const today = isoDate();
  const rent = Math.max(0, Number(monthlyRent || 0));
  const adv = Math.max(0, Number(advanceAmount || 0));
  const extraAdvanceMonths = rent > 0 ? Math.floor(adv / rent) : 0;
  const partialAdvance = rent > 0 ? adv % rent : 0;
  const nextAmount = partialAdvance > 0 ? Math.max(0, rent - partialAdvance) : rent;

  const latestPaidRent = charges
    .filter((c) => c.charge_type === 'rent' && c.status === 'paid')
    .sort((a, b) => b.due_date.localeCompare(a.due_date))[0];

  if (latestPaidRent) {
    const months = extractMonthsFromRentCharge(latestPaidRent, monthlyRent) + extraAdvanceMonths;
    const nextCycle = addMonthsIso(latestPaidRent.due_date, months);
    return {
      amount: nextAmount,
      dueDate: nextCycle,
      billed: false,
      coveredMonths: months,
    };
  }

  if (admissionDate) {
    let nextAnniversary = admissionDate;
    let guard = 0;
    while (nextAnniversary <= today && guard < 120) {
      guard += 1;
      nextAnniversary = addMonthsIso(admissionDate, guard);
    }
    if (extraAdvanceMonths > 0) {
      nextAnniversary = addMonthsIso(nextAnniversary, extraAdvanceMonths);
    }
    return {
      amount: nextAmount,
      dueDate: nextAnniversary,
      billed: false,
      coveredMonths: 1 + extraAdvanceMonths,
    };
  }

  const firstOfNext = (() => {
    const d = new Date(today + 'T00:00:00');
    return isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 1));
  })();
  return {
    amount: nextAmount,
    dueDate: addDays(addMonthsIso(firstOfNext, extraAdvanceMonths), 4),
    billed: false,
    coveredMonths: 1 + extraAdvanceMonths,
  };
}

/** Money paid but not applied to any charge yet (kept by the PG as an advance). */
export const advanceBalance = (payments: MyPayment[]) =>
  payments
    .filter((p) => p.status === 'confirmed')
    .reduce((s, p) => s + Number(p.amount) - p.payment_allocations.reduce((a, x) => a + Number(x.allocated_amount), 0), 0);

/** What a payment was for, e.g. "Rent Oct 2026" or "Rent Oct 2026 + 2 more"; "Advance payment" if unallocated. */
export function paymentTitle(p: MyPayment) {
  const names = p.payment_allocations.map((a) => a.rent_charges?.description).filter(Boolean) as string[];
  if (!names.length) return 'Advance payment';
  return names.length === 1 ? names[0] : `${names[0]} + ${names.length - 1} more`;
}
