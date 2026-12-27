/** Pure calculation helper for admission joining dues (multi-month rent + one-time deposit & setup fee - discount). */
export interface AdmissionDuesInput {
  monthly_rent?: string | number;
  months_paying?: string | number;
  security_deposit?: string | number;
  setup_fee?: string | number;
  discount?: string | number;
}

export interface AdmissionDuesBreakdown {
  months: number;
  monthlyRent: number;
  rentTotal: number;
  securityDeposit: number;
  setupFee: number;
  grossTotal: number;
  discount: number;
  netPayable: number;
}

export function computeAdmissionDues(input: AdmissionDuesInput): AdmissionDuesBreakdown {
  const rawMonths = Number(input.months_paying ?? 1);
  const months = Number.isFinite(rawMonths) && rawMonths >= 1 ? Math.floor(rawMonths) : 1;
  const monthlyRent = Math.max(0, Number(input.monthly_rent || 0));
  const rentTotal = monthlyRent * months;
  const securityDeposit = Math.max(0, Number(input.security_deposit || 0));
  const setupFee = Math.max(0, Number(input.setup_fee || 0));
  const grossTotal = rentTotal + securityDeposit + setupFee;
  const discount = Math.max(0, Number(input.discount || 0));
  const netPayable = Math.max(0, grossTotal - discount);

  return {
    months,
    monthlyRent,
    rentTotal,
    securityDeposit,
    setupFee,
    grossTotal,
    discount,
    netPayable,
  };
}
