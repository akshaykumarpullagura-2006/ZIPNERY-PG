/**
 * Data access for the resident portal. Queries carry no resident/building filter on purpose:
 * RLS returns only the signed-in resident's own charges, payments, complaints, meal responses
 * and the notices/menus of their building.
 */
import { q, rpc, toApiError } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import type { DayMenu, MyCharge, MyComplaint, MyPayment, MyPaymentSubmission, ResidentNotice, ResidentProfile, RoomTransferRecord } from './types';

/** The resident's current stay, or null when no active admission is linked to this login. */
export async function getMyProfile() {
  return (await rpc('my_resident_profile')) as unknown as ResidentProfile | null;
}

/** All my charges, latest due first (view rows are asserted). */
export function listMyCharges(): Promise<MyCharge[]> {
  return q(
    supabase
      .from('rent_charge_balances')
      .select('id,description,charge_type,due_date,amount,paid_amount,balance,status')
      .order('due_date', { ascending: false }),
  ) as unknown as Promise<MyCharge[]>;
}

/** My payments, newest first, with receipt number and the charges each payment was applied to. */
export function listMyPayments(): Promise<MyPayment[]> {
  return q(
    supabase
      .from('payment_transactions')
      .select(
        'id,amount,payment_method,paid_at,status,transaction_reference,receipts(receipt_number),' +
          'payment_allocations(allocated_amount,rent_charges(description,charge_type))',
      )
      .order('paid_at', { ascending: false }),
  ) as unknown as Promise<MyPayment[]>;
}

/** Resident's submitted payment proofs (pending / approved / rejected). */
export function listMyPaymentSubmissions(): Promise<MyPaymentSubmission[]> {
  return q(
    supabase
      .from('payment_submissions' as never)
      .select('id,amount,payment_method,transaction_reference,paid_at,notes,screenshot_path,status,review_note,created_at')
      .order('created_at', { ascending: false })
      .limit(50),
  ) as unknown as Promise<MyPaymentSubmission[]>;
}

/** Uploads a payment screenshot to the private `payment-proofs` bucket under the resident's scoped path. */
export async function uploadPaymentProofScreenshot(tenantId: string, residentId: string, file: File): Promise<string> {
  if (file.size > 5 * 1024 * 1024) throw new Error('Screenshot must be 5 MB or smaller.');
  const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const path = `${tenantId}/${residentId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('payment-proofs').upload(path, file, {
    contentType: file.type || 'image/png',
    upsert: false,
  });
  if (error) throw toApiError(error);
  return path;
}

/** Submits a resident payment proof for owner/manager approval. */
export async function submitPaymentProof(p: {
  amount: number;
  method: string;
  reference: string | null;
  paidAt: string;
  notes: string | null;
  screenshotPath?: string | null;
  extracted?: Record<string, unknown> | null;
}): Promise<string> {
  const { data, error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>)('submit_payment_proof', {
    p_amount: p.amount,
    p_method: p.method,
    p_reference: p.reference,
    p_paid_at: p.paidAt,
    p_notes: p.notes,
    p_screenshot_path: p.screenshotPath ?? null,
    p_extracted: p.extracted ?? null,
  });
  if (error) throw toApiError(error);
  return data as string;
}

/** Today's (or any date's) menu summary for the home card. */
export function listMenuSummary(date: string) {
  return q(supabase.from('meal_menus').select('meal_type,items,serving_start,serving_end').eq('meal_date', date));
}

export function listDayMenus(date: string): Promise<DayMenu[]> {
  return q(supabase.from('meal_menus').select('id,meal_type,items,serving_start,serving_end,change_reason').eq('meal_date', date));
}

/** Configured meal serving timings & optional snacks flag for the resident's PG. */
export async function getMyMealTimings() {
  const { data, error } = await supabase
    .from('meal_settings')
    .select('breakfast_start,breakfast_end,lunch_start,lunch_end,snacks_enabled,snacks_start,snacks_end,dinner_start,dinner_end')
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as import('../kitchen/types').MealTimings | null;
}

/** My "not eating" marks for a date. */
export function listMyMealAvailability(date: string) {
  return q(supabase.from('meal_availability').select('meal_type,is_unavailable').eq('meal_date', date));
}

/** Menus I have already rated. */
export function listMyMealReviews() {
  return q(supabase.from('meal_reviews').select('meal_menu_id,rating'));
}

/** Marks me as not eating (or eating again) for a meal; rejected after the cutoff. */
export function setMealAvailability(date: string, mealType: string, unavailable: boolean) {
  return rpc('set_meal_availability', { p_date: date, p_meal_type: mealType, p_unavailable: unavailable });
}

export function submitMealReview(menuId: string, rating: number, comment: string | null) {
  return rpc('submit_meal_review', { p_menu: menuId, p_rating: rating, p_comment: comment });
}

export function listMyComplaints(): Promise<MyComplaint[]> {
  return q(
    supabase
      .from('complaints')
      .select('id,title,category,status,priority,submitted_at,resolution_notes')
      .order('submitted_at', { ascending: false }),
  );
}

/** Raises a complaint; the server stamps my room and building at submission time. */
export function createComplaint(c: { category: string; title: string; description: string; priority: string }) {
  return rpc('create_complaint', { p_category: c.category, p_title: c.title, p_description: c.description, p_priority: c.priority });
}

/** All published notices visible to me, newest first. */
export function listPublishedNotices(): Promise<ResidentNotice[]> {
  return q(
    supabase.from('notices').select('id,title,body,category,published_at').eq('status', 'published').order('published_at', { ascending: false }),
  );
}

/** The three latest published notices (home card). */
export function listLatestNotices() {
  return q(
    supabase
      .from('notices')
      .select('id,title,category,published_at')
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .limit(3),
  );
}

/** Records that I have seen a notice (feeds the staff "read by" count). */
export function markNoticeRead(noticeId: string) {
  return rpc('mark_notice_read', { p_notice: noticeId });
}

/** Room transfers and bed swaps with financial terms for the current resident. */
export async function listMyRoomTransfers(): Promise<RoomTransferRecord[]> {
  const { data, error } = await (supabase as unknown as {
    from: (t: string) => {
      select: (c: string) => {
        order: (col: string, opts: { ascending: boolean }) => Promise<{ data: RoomTransferRecord[] | null; error: { message?: string; code?: string } | null }>;
      };
    };
  })
    .from('resident_room_transfers')
    .select(
      'id,transfer_kind,from_building_name,from_room_number,from_bed_label,from_monthly_rent,' +
        'to_building_name,to_room_number,to_bed_label,to_monthly_rent,' +
        'rent_difference,deposit_amount,amount_paid,next_due_amount,paid_until,remaining_months,swap_date,notes,status,created_at,accepted_at,rejection_reason,rejected_at',
    )
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Resident acknowledges and accepts a room transfer/swap and its financial terms. */
export async function acceptRoomTransfer(transferId: string): Promise<boolean> {
  const { error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message?: string; code?: string } | null }>)('accept_room_transfer', {
    p_transfer: transferId,
  });
  if (error) throw error;
  return true;
}

/** Resident rejects a pending room transfer/swap with a reason, reverting room & rent back to before. */
export async function rejectRoomTransfer(transferId: string, reason: string): Promise<boolean> {
  const { error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ error: { message?: string; code?: string } | null }>)('reject_room_transfer', {
    p_transfer: transferId,
    p_reason: reason,
  });
  if (error) throw error;
  return true;
}
