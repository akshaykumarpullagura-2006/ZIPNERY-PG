import { describe, expect, it } from 'vitest';
import { computeAdmissionDues } from './dues';

describe('computeAdmissionDues', () => {
  it('defaults to 1 month when months_paying is omitted', () => {
    const res = computeAdmissionDues({
      monthly_rent: '7000',
      security_deposit: '1500',
      setup_fee: '0',
    });
    expect(res.months).toBe(1);
    expect(res.rentTotal).toBe(7000);
    expect(res.securityDeposit).toBe(1500);
    expect(res.grossTotal).toBe(8500);
    expect(res.netPayable).toBe(8500);
  });

  it('multiplies only monthly_rent by months_paying and never multiplies security_deposit or setup_fee', () => {
    const res = computeAdmissionDues({
      monthly_rent: '7000',
      months_paying: '2',
      security_deposit: '1500',
      setup_fee: '500',
      discount: '0',
    });
    expect(res.months).toBe(2);
    expect(res.rentTotal).toBe(14000);
    expect(res.securityDeposit).toBe(1500);
    expect(res.setupFee).toBe(500);
    expect(res.grossTotal).toBe(16000);
    expect(res.netPayable).toBe(16000);
  });

  it('subtracts admission discount from grossTotal without going below zero', () => {
    const res = computeAdmissionDues({
      monthly_rent: 7000,
      months_paying: 3,
      security_deposit: 1500,
      setup_fee: 500,
      discount: 1000,
    });
    expect(res.rentTotal).toBe(21000);
    expect(res.grossTotal).toBe(23000);
    expect(res.netPayable).toBe(22000);
  });

  it('clamps invalid or zero months_paying to 1', () => {
    expect(computeAdmissionDues({ monthly_rent: 7000, months_paying: 0, security_deposit: 1500 }).months).toBe(1);
    expect(computeAdmissionDues({ monthly_rent: 7000, months_paying: '', security_deposit: 1500 }).months).toBe(1);
  });
});
