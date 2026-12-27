/** Row shapes for rent charges, payments and receipts. */

/** A receipt relation as PostgREST may return it (array, single object or none). */
export type ReceiptRef = { receipt_number: string }[] | { receipt_number: string } | null;

/** An unpaid or partly paid charge (`rent_charge_balances` view) with the resident's name. */
export interface OpenCharge {
  id: string;
  resident_id: string;
  description: string;
  charge_type: string;
  due_date: string;
  amount: number;
  paid_amount: number;
  balance: number;
  status: string;
  residents: { full_name: string; phone: string };
}

/** A resident's own open charge, as shown in the payment allocation preview. */
export interface ChargeBalance {
  id: string;
  description: string;
  due_date: string;
  balance: number;
  status: string;
}

export interface Payment {
  id: string;
  amount: number;
  payment_method: string;
  paid_at: string;
  /** confirmed | reversed */
  status: string;
  transaction_reference: string | null;
  reversal_reason: string | null;
  residents: { full_name: string; phone?: string; resident_code?: string | null };
  receipts: ReceiptRef;
}

/** Active resident for pickers, with their current outstanding amount. */
export interface BillingResident {
  id: string;
  full_name: string;
  phone?: string;
  resident_code?: string | null;
  room_number: string;
  bed_label: string;
  outstanding: number;
}

/** Result of `record_payment`. `unallocated` is kept as an advance. */
export interface RecordPaymentResult {
  receipt_number: string;
  unallocated: number;
}

/** Resident-submitted payment proof awaiting or after admin approval. */
export interface PaymentSubmissionRow {
  id: string;
  tenant_id: string;
  building_id: string;
  resident_id: string;
  amount: number;
  payment_method: string;
  transaction_reference: string | null;
  paid_at: string;
  notes: string | null;
  screenshot_path: string | null;
  extracted_details: { amount?: string | null; reference?: string | null; paidAt?: string | null; detected?: boolean } | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_at: string | null;
  review_note: string | null;
  payment_transaction_id: string | null;
  created_at: string;
  residents: { full_name: string; phone: string; resident_code: string | null } | null;
  buildings: { name: string } | null;
}
