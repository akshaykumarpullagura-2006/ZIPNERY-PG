/**
 * Data access for residents, admissions and checkout.
 *
 * Admission workflow (SQL in migration 8):
 * 1. `create_admission` (owner/manager) creates the resident + a pending admission and holds the bed.
 *    It is idempotent on its key, so a retried submit reuses the same admission.
 * 2. `review_admission` (owner only) approves → allocates the bed and creates first charges, or rejects.
 * 3. The resident signs up with the email on file and is linked by `claim_pending_access`.
 * 4. `checkout_resident` releases the bed; history is kept.
 */
import { createClient } from '@supabase/supabase-js';
import { q, rpc } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { registerResidents } from '../../lib/residentCode';
import { normalizePhone } from '../../lib/validation';
import type {
  AdmissionCharge, AdmissionRow, ResidentCharge, ResidentComplaint, ResidentDetails, ResidentPatch, ResidentPayment, ResidentRow,
} from './types';

// `resident_directory` and `rent_charge_balances` are views: every column is typed nullable,
// so their row shapes are asserted here.

/** Active residents of a building, by room number. */
export async function listActiveResidents(buildingId: string): Promise<ResidentRow[]> {
  const rows = (await q(
    supabase.from('resident_directory').select('*').eq('building_id', buildingId).eq('status', 'active').order('room_number'),
  )) as unknown as ResidentRow[];
  registerResidents(rows);
  return rows;
}

/** Single resident directory row (for resident drawer), with room, bed, dues, and portal status. */
export async function getResidentRow(residentId: string): Promise<ResidentRow | null> {
  const rows = (await q(
    supabase.from('resident_directory').select('*').eq('id', residentId).limit(1),
  )) as unknown as ResidentRow[];
  if (rows[0]) registerResidents(rows);
  return rows[0] ?? null;
}

/** Residents who checked out of this building (found through their completed admissions), by name. */
export async function listPastResidents(buildingId: string): Promise<ResidentRow[]> {
  const adm = await q(supabase.from('admissions').select('resident_id').eq('building_id', buildingId).eq('status', 'completed'));
  if (!adm.length) return [];
  const rows = (await q(
    supabase.from('resident_directory').select('*').in('id', adm.map((a) => a.resident_id)).order('full_name'),
  )) as unknown as ResidentRow[];
  registerResidents(rows);
  return rows;
}

/** Open / in-progress complaints of a building (ids only, for the count tile). */
export function listOpenComplaintIds(buildingId: string | null) {
  if (!buildingId) return Promise.resolve([]);
  return q(supabase.from('complaints').select('id', { count: 'exact' }).eq('building_id', buildingId).in('status', ['open', 'in_progress']));
}

export function getResident(residentId: string): Promise<ResidentDetails> {
  return q(supabase.from('residents').select('*').eq('id', residentId).single());
}

/** Staff edit of contact details. RLS + column grants limit what can change. */
export async function updateResident(residentId: string, patch: ResidentPatch) {
  await q(supabase.from('residents').update(patch).eq('id', residentId).select('id').single());
  return true;
}

/** All charges of a resident, latest due first. */
export function listResidentCharges(residentId: string): Promise<ResidentCharge[]> {
  return q(
    supabase
      .from('rent_charge_balances')
      .select('id,description,charge_type,due_date,amount,paid_amount,balance,status')
      .eq('resident_id', residentId)
      .order('due_date', { ascending: false }),
  ) as unknown as Promise<ResidentCharge[]>;
}

export function listResidentPayments(residentId: string): Promise<ResidentPayment[]> {
  return q(
    supabase
      .from('payment_transactions')
      .select('id,amount,payment_method,paid_at,status,transaction_reference,receipts(receipt_number)')
      .eq('resident_id', residentId)
      .order('paid_at', { ascending: false }),
  );
}

export function listResidentComplaints(residentId: string): Promise<ResidentComplaint[]> {
  return q(
    supabase
      .from('complaints')
      .select('id,title,status,submitted_at,priority')
      .eq('resident_id', residentId)
      .order('submitted_at', { ascending: false }),
  );
}

// ---------------------------------------------------------------- Admissions

/** Latest 300 admissions of a building (or all tenant buildings) with resident, bed and location. */
export function listAdmissions(buildingId?: string | null): Promise<AdmissionRow[]> {
  let query = supabase
    .from('admissions')
    .select(
      'id,status,admission_date,monthly_rent,security_deposit,setup_fee,months_paying,mess_included,source,review_notes,created_at,approved_at,' +
        'residents(id,full_name,phone,email,user_id,occupation,id_number_last4,status),' +
        'rooms(room_number),beds(bed_label),floors(name),buildings(name)',
    );

  if (buildingId) {
    query = query.eq('building_id', buildingId);
  }

  return q(
    query
      .order('created_at', { ascending: false })
      .limit(300),
  ) as unknown as Promise<AdmissionRow[]>;
}

/** Charges created by an admission (after approval). */
export function listAdmissionCharges(admissionId: string): Promise<AdmissionCharge[]> {
  return q(
    supabase
      .from('rent_charge_balances')
      .select('id,description,amount,paid_amount,balance,status')
      .eq('admission_id', admissionId)
      .order('due_date'),
  ) as unknown as Promise<AdmissionCharge[]>;
}

/** Owner approves (allocates bed, creates charges) or rejects (releases the held bed). */
export function reviewAdmission(admissionId: string, decision: 'approve' | 'reject', notes: string | null) {
  return rpc('review_admission', { p_admission: admissionId, p_decision: decision, p_notes: notes });
}

/** Owner updates rent, deposit, setup fee, admission date, or mess option on a pending admission. */
export async function updatePendingAdmissionTerms(
  admissionId: string,
  terms: {
    admissionDate: string;
    monthlyRent: number;
    securityDeposit: number;
    setupFee: number;
    messIncluded: boolean;
    monthsPaying: number;
  },
) {
  const { error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message?: string; code?: string } | null }>)('update_pending_admission_terms', {
    p_admission: admissionId,
    p_admission_date: terms.admissionDate,
    p_monthly_rent: terms.monthlyRent,
    p_security_deposit: terms.securityDeposit,
    p_setup_fee: terms.setupFee,
    p_mess_included: terms.messIncluded,
    p_months_paying: terms.monthsPaying,
  });
  if (error) throw error;
}

export interface AdmissionPaymentOptions {
  status: 'paid' | 'not_paid';
  method?: 'upi' | 'cash';
  reference?: string | null;
  reminderDate?: string | null;
  reminderNote?: string | null;
  discount?: number;
  months?: number;
}

/** Update an existing charge's amount, description, or due date. */
export async function updateCharge(c: { chargeId: string; amount: number; description?: string; dueDate?: string }): Promise<void> {
  const res = await fetch('/api/billing/update-charge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(c),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update charge');
  }
}

/** Apply a discount or concession to charges without recording income/profit. */
export async function applyDiscount(d: { residentId: string; discountAmount: number; chargeId?: string; reason?: string }): Promise<void> {
  const res = await fetch('/api/billing/apply-discount', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(d),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to apply discount');
  }
}

/** Add a new charge (utility, meal, late fee, other) for a resident. */
export function addCharge(residentId: string, type: string, description: string, amount: number, due: string) {
  return rpc('add_charge', {
    p_resident: residentId,
    p_type: type,
    p_description: description,
    p_amount: amount,
    p_due: due,
  });
}

/** Waive a charge via database function. */
export function waiveCharge(chargeId: string, reason: string) {
  return rpc('waive_charge', { p_charge: chargeId, p_reason: reason });
}

/** Transfer resident to a vacant bed (atomic DB RPC with transfer & money history). */
export async function transferResidentBed(t: { residentId: string; newBedId: string; newRent?: number; notes?: string; swapDate?: string }): Promise<void> {
  const { error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message?: string; code?: string } | null }>)('transfer_resident_bed', {
    p_resident: t.residentId,
    p_new_bed: t.newBedId,
    p_new_rent: t.newRent ?? null,
    p_notes: t.notes ?? null,
    p_swap_date: t.swapDate ?? null,
  });
  if (error) throw error;
}

/** Swap beds between two active residents (atomic DB RPC with rent adjustment & transfer history). */
export async function swapResidentBeds(s: {
  residentIdA: string;
  residentIdB: string;
  notes?: string;
  newRentA?: number;
  newRentB?: number;
  swapDate?: string;
}): Promise<void> {
  const { error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message?: string; code?: string } | null }>)('swap_resident_beds', {
    p_resident_a: s.residentIdA,
    p_resident_b: s.residentIdB,
    p_notes: s.notes ?? null,
    p_new_rent_a: s.newRentA ?? null,
    p_new_rent_b: s.newRentB ?? null,
    p_swap_date: s.swapDate ?? null,
  });
  if (error) throw error;
}

/** Update monthly rent for future billing cycles. */
export async function updateResidentMonthlyRent(residentId: string, monthlyRent: number): Promise<void> {
  const res = await fetch('/api/resident/update-monthly-rent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ residentId, monthlyRent }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update monthly rent');
  }
}

/** Auto-approves an admission immediately upon creation so bed is allocated and resident is active, and activates portal access. */
export async function autoApproveAdmission(
  admissionId: string,
  password?: string,
  payment?: AdmissionPaymentOptions,
): Promise<void> {
  const res = await fetch('/api/auth/approve-admission-portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      admissionId,
      decision: 'approve',
      notes: 'Direct admission auto-approved with instant portal activation',
      password: password || undefined,
      payment,
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Failed to auto-approve admission and activate portal');
  }
}

/**
 * Checks if a contact/mobile number is already registered with an active or pending resident in this PG/tenant.
 * Returns information about the duplicate resident if found.
 */
export async function checkContactRegistered(
  phone: string,
  excludeResidentId?: string,
): Promise<{ isDuplicate: boolean; resident?: { id: string; name: string; phone: string; status: string } }> {
  const norm = normalizePhone(phone);
  if (!norm || norm.length < 10) return { isDuplicate: false };

  try {
    const { data: residents, error } = await supabase
      .from('residents')
      .select('id, full_name, phone, status')
      .in('status', ['pending', 'active']);

    if (error) {
      console.warn('Error checking duplicate contact:', error);
      return { isDuplicate: false };
    }

    const match = (residents || []).find((r) => {
      if (excludeResidentId && r.id === excludeResidentId) return false;
      return normalizePhone(r.phone) === norm;
    });

    if (match) {
      return {
        isDuplicate: true,
        resident: {
          id: match.id,
          name: match.full_name,
          phone: match.phone,
          status: match.status,
        },
      };
    }
  } catch (err) {
    console.warn('checkContactRegistered caught error:', err);
  }

  return { isDuplicate: false };
}

export interface CreateAdmissionInput {
  bedId: string;
  resident: Record<string, unknown>;
  terms: Record<string, unknown>;
  idempotencyKey: string;
}

/** Creates the resident and a pending admission holding the bed. Returns the admission id. */
export function createAdmission(a: CreateAdmissionInput) {
  return rpc('create_admission', {
    p_bed: a.bedId,
    p_resident: a.resident,
    p_terms: a.terms,
    p_idempotency_key: a.idempotencyKey,
  });
}

/** Resident id of an admission (to attach KYC documents after creating it). */
export async function getAdmissionResidentId(admissionId: string) {
  // `.single()` returns an error (thrown by q) when the row is missing, so `adm` is always set here.
  const adm = await q<{ resident_id: string }>(supabase.from('admissions').select('resident_id').eq('id', admissionId).single());
  return adm.resident_id;
}

/** Ends the stay: releases the bed, records any deposit refund and returns remaining dues. */
export async function checkoutResident(c: { admissionId: string | null; date: string; reason: string | null; depositRefund: number }) {
  const result = await rpc('checkout_resident', {
    p_admission: c.admissionId,
    p_checkout_date: c.date,
    p_reason: c.reason,
    p_deposit_refund: c.depositRefund,
  });
  return result as unknown as { outstanding: number };
}

// ---------------------------------------------------------------- Resident Portal Server / Access Management

export interface ResidentPortalAccount {
  id: string;
  resident_code?: string;
  tenant_id: string;
  user_id: string | null;
  full_name: string;
  phone: string;
  email: string | null;
  resident_status: string;
  portal_status: 'active' | 'suspended' | 'no_account' | string;
  room_number: string;
  bed_label: string;
  building_name: string;
  created_at: string;
}

export async function listResidentPortalAccounts(buildingId?: string | null): Promise<ResidentPortalAccount[]> {
  let dirQuery = supabase
    .from('resident_directory')
    .select('*')
    .order('created_at', { ascending: false });
  if (buildingId && buildingId !== 'all') dirQuery = dirQuery.eq('building_id', buildingId);

  const [dirRaw, resRows, memRows] = await Promise.all([
    q(dirQuery),
    q<{ id: string; user_id: string | null }[]>(supabase.from('residents').select('id,user_id')),
    q<{ tenant_id: string; user_id: string | null; status: string }[]>(
      supabase.from('tenant_memberships').select('tenant_id,user_id,status').eq('role', 'resident'),
    ),
  ]);

  const dirRows = dirRaw as unknown as {
    id: string;
    resident_code?: string | null;
    tenant_id: string;
    full_name: string;
    phone: string;
    email: string | null;
    status: string;
    has_login: boolean;
    created_at: string;
    building_id: string | null;
    building_name: string | null;
    room_number: string | null;
    bed_label: string | null;
  }[];

  const userMap = new Map<string, string | null>();
  for (const r of resRows) userMap.set(r.id, r.user_id);

  const memMap = new Map<string, string>();
  for (const m of memRows) {
    if (m.user_id) memMap.set(`${m.tenant_id}:${m.user_id}`, m.status);
  }

  return dirRows.map((r) => {
    const userId = userMap.get(r.id) ?? null;
    const hasLogin = Boolean(userId || r.has_login);
    const portalStatus = hasLogin
      ? (userId ? memMap.get(`${r.tenant_id}:${userId}`) : null) || (r.status === 'blocked' ? 'suspended' : 'active')
      : 'no_account';

    return {
      id: r.id,
      resident_code: r.resident_code || undefined,
      tenant_id: r.tenant_id,
      user_id: userId,
      full_name: r.full_name,
      phone: r.phone,
      email: r.email,
      resident_status: r.status,
      portal_status: portalStatus,
      room_number: r.room_number ?? '—',
      bed_label: r.bed_label ?? '—',
      building_name: r.building_name ?? '—',
      created_at: r.created_at,
    };
  });
}

export async function approveAdmissionWithPortal(params: {
  admissionId: string;
  decision: 'approve' | 'reject';
  notes?: string;
  password?: string;
}) {
  const res = await fetch('/api/auth/approve-admission-portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || 'Failed to approve admission');
  return data;
}

export async function setResidentPortalPassword(params: {
  residentId: string;
  phone?: string;
  email?: string;
  fullName?: string;
  password: string;
  tenantId?: string;
}) {
  try {
    const res = await fetch('/api/auth/set-resident-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (res.ok && !data.error) return data;
      if (res.status < 500) throw new Error(data.error || 'Failed to save resident password');
    }
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('fetch')) {
      throw err;
    }
  }

  // Fallback for static/Vercel hosting where /api/auth/set-resident-password is unavailable:
  // Use an isolated in-memory Supabase client so the owner's active session is never overwritten.
  const cleanPhone = (params.phone || '').replace(/\D/g, '').slice(-10);
  const targetEmail =
    params.email && params.email.includes('@')
      ? params.email.trim().toLowerCase()
      : `${cleanPhone || params.residentId}@resident.zipnary.internal`;

  // Try updating password for an already-linked resident first (avoids 422 on signUp).
  const { error: preResetErr } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message?: string; code?: string } | null }>)('reset_resident_portal_password', {
    p_resident: params.residentId,
    p_new_password: params.password,
  });
  if (!preResetErr) {
    return { ok: true, email: targetEmail };
  }
  if (
    preResetErr.message &&
    !preResetErr.message.includes('no linked portal account') &&
    !preResetErr.message.includes('Could not find the function')
  ) {
    throw new Error(preResetErr.message);
  }

  const ephemeral = createClient(
    import.meta.env.VITE_SUPABASE_URL as string,
    import.meta.env.VITE_SUPABASE_ANON_KEY as string,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  let userId = '';
  const { data: signData, error: signErr } = await ephemeral.auth.signUp({
    email: targetEmail,
    password: params.password,
    options: {
      data: { full_name: params.fullName || 'Resident', role: 'resident', must_change_password: true },
    },
  });

  if (signErr) {
    if (signErr.message?.toLowerCase().includes('already registered')) {
      const { error: resetErr } = await (supabase.rpc as unknown as (
        fn: string,
        args: Record<string, unknown>,
      ) => Promise<{ error: { message?: string; code?: string } | null }>)('reset_resident_portal_password', {
        p_resident: params.residentId,
        p_new_password: params.password,
      });
      if (!resetErr) {
        return { ok: true, email: targetEmail };
      }

      const { data: inData, error: inErr } = await ephemeral.auth.signInWithPassword({
        email: targetEmail,
        password: params.password,
      });
      if (inErr || !inData.user?.id) {
        throw new Error(resetErr.message || inErr?.message || signErr.message);
      }
      userId = inData.user.id;
    } else {
      throw new Error(signErr.message || 'Failed to create resident portal account');
    }
  } else if (signData.user?.id) {
    userId = signData.user.id;
  }

  if (!userId) {
    throw new Error('Could not create resident portal user');
  }

  const { error: linkErr } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message?: string; code?: string } | null }>)('link_resident_portal_user', {
    p_resident: params.residentId,
    p_user_id: userId,
  });
  if (linkErr) {
    throw new Error(linkErr.message || 'Failed to link resident portal account');
  }

  return { ok: true, email: targetEmail, userId };
}

export async function manageResidentPortalAccess(params: {
  residentId: string;
  action: 'suspend' | 'reactivate' | 'remove_access';
  tenantId?: string;
}) {
  const res = await fetch('/api/auth/manage-resident-access', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || 'Failed to update resident access');
  return data;
}
