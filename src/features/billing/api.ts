/**
 * Data access for rent billing: charges, payments, allocations and receipts.
 *
 * Money rules (enforced in SQL, see migration 9):
 * - Charges and payments are separate; a payment is allocated to charges oldest-first.
 * - `record_payment` is idempotent on its key and issues a receipt number.
 * - Payments are never edited; `reverse_payment` marks one reversed and re-opens the charges it paid.
 */
import { q, rpc, toApiError } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import type { BillingResident, ChargeBalance, OpenCharge, Payment, PaymentSubmissionRow, RecordPaymentResult } from './types';

/** Charge statuses that still have a balance. */
const OPEN = ['unpaid', 'partially_paid'];

// Views report every column as nullable; rows from these views always have them, so shapes are asserted.

/** Open charges of a building with resident name/phone, oldest due first. */
export function listOpenCharges(buildingId: string): Promise<OpenCharge[]> {
  return q(
    supabase
      .from('rent_charge_balances')
      .select('id,resident_id,description,charge_type,due_date,amount,paid_amount,balance,status,residents(full_name,phone)')
      .eq('building_id', buildingId)
      .in('status', OPEN)
      .order('due_date'),
  ) as unknown as Promise<OpenCharge[]>;
}

/** Open charges of one resident, oldest due first. */
export function listResidentOpenCharges(residentId: string): Promise<ChargeBalance[]> {
  return q(
    supabase
      .from('rent_charge_balances')
      .select('id,description,due_date,balance,status')
      .eq('resident_id', residentId)
      .in('status', OPEN)
      .order('due_date'),
  ) as unknown as Promise<ChargeBalance[]>;
}

/** Latest 500 payments of a building with resident and receipt number. */
export function listPayments(buildingId: string): Promise<Payment[]> {
  return q(
    supabase
      .from('payment_transactions')
      .select('id,amount,payment_method,paid_at,status,transaction_reference,reversal_reason,residents(full_name,phone),receipts(receipt_number)')
      .eq('building_id', buildingId)
      .order('paid_at', { ascending: false })
      .limit(500),
  );
}

/** Active residents of a building (or all accessible buildings if buildingId is null/'all') for pickers, alphabetical. */
export function listBillingResidents(buildingId?: string | null): Promise<BillingResident[]> {
  let query = supabase
    .from('resident_directory')
    .select('id,full_name,phone,room_number,bed_label,outstanding,building_id,building_name')
    .eq('status', 'active');
  if (buildingId && buildingId !== 'all') {
    query = query.eq('building_id', buildingId);
  }
  return q(query.order('full_name')) as unknown as Promise<BillingResident[]>;
}

export interface RecordPaymentInput {
  residentId: string;
  amount: number;
  method: string;
  reference: string | null;
  paidAt: string;
  notes: string | null;
  idempotencyKey: string;
}

/** Records a payment; with no explicit allocations the server applies it to the oldest dues first. */
export async function recordPayment(p: RecordPaymentInput) {
  const result = await rpc('record_payment', {
    p_resident: p.residentId,
    p_amount: p.amount,
    p_method: p.method,
    p_reference: p.reference,
    p_paid_at: p.paidAt,
    p_allocations: null,
    p_idempotency_key: p.idempotencyKey,
    p_notes: p.notes,
  });
  return result as unknown as RecordPaymentResult;
}

/** Creates the month's rent charge for every active resident; already-billed residents are skipped. Returns the count. */
export function generateMonthlyCharges(buildingId: string, monthFirstDay: string) {
  return rpc('generate_monthly_charges', { p_building: buildingId, p_month: monthFirstDay });
}

/** Adds a one-off charge (utility, late fee, meal, other) to a resident. */
export function addCharge(c: { residentId: string; type: string; description: string; amount: number; due: string }) {
  return rpc('add_charge', {
    p_resident: c.residentId,
    p_type: c.type,
    p_description: c.description,
    p_amount: c.amount,
    p_due: c.due,
  });
}

/** Owner only. Keeps the original record, marks it reversed and re-opens the charges it paid. */
export function reversePayment(paymentId: string, reason: string) {
  return rpc('reverse_payment', { p_payment: paymentId, p_reason: reason });
}

// ---------------------------------------------------------------- Payment Approvals & QR

/** Lists resident payment proof submissions (RLS-scoped; optionally filtered by building). */
export function listPaymentSubmissions(buildingId?: string | null): Promise<PaymentSubmissionRow[]> {
  let b = supabase
    .from('payment_submissions' as never)
    .select(
      'id,tenant_id,building_id,resident_id,amount,payment_method,transaction_reference,paid_at,notes,screenshot_path,extracted_details,status,reviewed_at,review_note,payment_transaction_id,created_at,residents(full_name,phone,resident_code),buildings(name)',
    )
    .order('created_at', { ascending: false })
    .limit(200);
  if (buildingId) b = b.eq('building_id', buildingId);
  return q(b) as unknown as Promise<PaymentSubmissionRow[]>;
}

/** Returns a short-lived signed URL to view a private payment proof screenshot. */
export async function getPaymentProofUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('payment-proofs').createSignedUrl(path, 300);
  if (error) throw toApiError(error);
  return data.signedUrl;
}

/** Approves (atomically records payment + receipt) or rejects a resident payment submission. */
export async function reviewPaymentSubmission(
  submissionId: string,
  decision: 'approve' | 'reject',
  note?: string | null,
) {
  const { data, error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>)('review_payment_submission', {
    p_submission: submissionId,
    p_decision: decision,
    p_note: note ?? null,
  });
  if (error) throw toApiError(error);
  return data;
}

/** Reads the tenant's current payment QR URL and UPI ID. */
export async function getTenantPaymentQr(
  tenantId: string,
): Promise<{ payment_qr_url: string | null; payment_upi_id: string | null }> {
  const row = await q<{ payment_qr_url: string | null; payment_upi_id: string | null } | null>(
    supabase.from('tenants').select('payment_qr_url,payment_upi_id' as never).eq('id', tenantId).maybeSingle(),
  );
  return row ?? { payment_qr_url: null, payment_upi_id: null };
}

/** Uploads a PG payment QR image to `payment-qr-codes` and returns its public URL. */
export async function uploadTenantPaymentQr(tenantId: string, file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error('QR image must be 5 MB or smaller.');
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const path = `${tenantId}/qr-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('payment-qr-codes').upload(path, file, {
    contentType: file.type || 'image/png',
    upsert: true,
  });
  if (error) throw toApiError(error);
  const { data } = supabase.storage.from('payment-qr-codes').getPublicUrl(path);
  return data.publicUrl;
}

/** Saves the PG payment QR URL and UPI ID on the tenant record. */
export async function updateTenantPaymentQr(qrUrl: string | null, upiId: string | null): Promise<void> {
  const { error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message?: string; code?: string } | null }>)('update_tenant_payment_qr', {
    p_qr_url: qrUrl,
    p_upi_id: upiId,
  });
  if (error) throw toApiError(error);
}
