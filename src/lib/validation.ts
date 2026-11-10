/** Client-side input checks for resident details (the database validates again). */

/** 10–15 digits, optional leading +, spaces allowed. */
export const PHONE_RE = /^\+?[0-9 ]{10,15}$/;
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** Last 4 characters of an ID document. */
export const ID_LAST4_RE = /^[0-9A-Za-z]{4}$/;

/**
 * Normalizes a contact/phone number to its last 10 digits for accurate duplicate checks.
 * Strips formatting characters (+, spaces, hyphens).
 */
export function normalizePhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}
