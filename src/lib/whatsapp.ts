/**
 * Central WhatsApp integration utility for ZIPCO PG SaaS.
 * Handles phone number normalization for Indian/international numbers, direct WhatsApp links,
 * and standardized message templates for:
 * 1. Admission Welcome Message
 * 2. Payment Receipt & Confirmation (with remaining balance and next due date)
 * 3. Rent & Overdue Payment Reminders
 * 4. Room Transfer / Swap Confirmations
 * 5. Checkout & Deposit Settlement
 * 6. Resident Portal Login Credentials
 */
import { fmtDate, inr, label } from './format';

/** Normalizes a mobile number to the E.164-like format expected by WhatsApp wa.me links. */
export function cleanWhatsAppPhone(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  // 10-digit Indian standard number without country code
  if (digits.length === 10) return `91${digits}`;
  // 11 digits starting with 0 (e.g. 09876543210)
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

/** Generates a direct `https://wa.me/...` URL with pre-filled message text. */
export function getWhatsAppUrl(phone: string | undefined | null, text: string): string {
  const clean = cleanWhatsAppPhone(phone);
  const encoded = encodeURIComponent(text.trim());
  return clean ? `https://wa.me/${clean}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

/** Opens WhatsApp in a new tab/window. */
export function openWhatsApp(phone: string | undefined | null, text: string): void {
  const url = getWhatsAppUrl(phone, text);
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

// ---------------------------------------------------------------- Templates

export interface WelcomeMessageData {
  businessName?: string | null;
  residentName: string;
  residentCode?: string | null;
  phone?: string | null;
  buildingName?: string | null;
  roomNumber?: string | null;
  bedLabel?: string | null;
  admissionDate?: string | null;
  monthlyRent?: number | string | null;
  securityDeposit?: number | string | null;
  messIncluded?: boolean | null;
  portalUrl?: string | null;
  password?: string | null;
  pgPhone?: string | null;
  pgAddress?: string | null;
}

/** 1. Welcome Message sent upon new admission / onboarding */
export function buildWelcomeWhatsAppMessage(d: WelcomeMessageData): string {
  const brand = d.businessName || 'ZIPCO PG & Living';
  const resCode = d.residentCode ? ` (${d.residentCode})` : '';
  const roomInfo = d.roomNumber ? `Room ${d.roomNumber}${d.bedLabel ? ` · Bed ${d.bedLabel}` : ''}` : 'Allocated Bed';
  const rent = d.monthlyRent != null ? inr(d.monthlyRent, true) : 'As agreed';
  const dep = d.securityDeposit != null ? inr(d.securityDeposit, true) : '—';
  const mess = d.messIncluded !== false ? 'Included 🍽️' : 'Not included';
  const dateStr = d.admissionDate ? fmtDate(d.admissionDate) : 'Today';

  const lines: string[] = [
    `*Welcome to ${brand}!* 🏡✨`,
    '',
    `Dear ${d.residentName}${resCode},`,
    `We are delighted to welcome you to our PG community! Here are your admission & room details:`,
    '',
    `━━━━━━━━━━━━━━━━━━━━`,
    d.residentCode ? `🆔 *Resident ID:* ${d.residentCode}` : '',
    d.buildingName ? `🏢 *Building:* ${d.buildingName}` : '',
    `🚪 *Allotment:* ${roomInfo}`,
    `📅 *Admission Date:* ${dateStr}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    '',
    `💰 *Fee & Deposit Summary:*`,
    `• Monthly Rent: ${rent}`,
    `• Security Deposit: ${dep}`,
    `• Mess / Food: ${mess}`,
    '',
    `🌐 *Resident Portal Access:*`,
    `View your room details, rent receipts, daily food menus, and raise complaints:`,
    d.portalUrl ? `🔗 *Login Link:* ${d.portalUrl}` : '',
    d.phone ? `📱 *Login ID:* ${d.phone}${d.residentCode ? ` or ${d.residentCode}` : ''}` : '',
    d.password ? `🔑 *Initial Password:* ${d.password}` : '🔑 *Password:* Use your mobile number to sign in or reset password',
    '',
    d.pgPhone ? `📞 *PG Office Contact:* ${d.pgPhone}` : '',
    d.pgAddress ? `📍 *Address:* ${d.pgAddress}` : '',
    '',
    `We wish you a pleasant and comfortable stay with us!`,
    `Warm regards,`,
    `*${brand} Management*`,
  ];

  return lines.filter(Boolean).join('\n');
}

export interface PaymentReceiptData {
  businessName?: string | null;
  residentName: string;
  residentCode?: string | null;
  amount: number | string;
  paymentMethod?: string | null;
  receiptNumber?: string | null;
  transactionReference?: string | null;
  paidAt?: string | null;
  remainingBalance?: number | string | null;
  nextDueDate?: string | null;
  nextDueAmount?: number | string | null;
  advanceAmount?: number | string | null;
  pgPhone?: string | null;
}

/** 2. Payment Receipt Confirmation sent after recording a payment */
export function buildPaymentReceiptWhatsAppMessage(d: PaymentReceiptData): string {
  const brand = d.businessName || 'ZIPCO PG & Living';
  const resCode = d.residentCode ? ` (${d.residentCode})` : '';
  const methodLabel = d.paymentMethod ? label(d.paymentMethod) : 'Online / UPI';
  const receiptStr = d.receiptNumber ? `#${d.receiptNumber}` : 'Recorded';
  const dateStr = d.paidAt ? fmtDate(d.paidAt) : fmtDate(new Date().toISOString());
  const balanceNum = d.remainingBalance != null ? Number(d.remainingBalance) : 0;
  const isCleared = balanceNum <= 0;

  const lines: string[] = [
    `*Payment Confirmation — ${brand}* 🧾`,
    '',
    `Dear ${d.residentName}${resCode},`,
    `Thank you! Your payment has been successfully recorded in our system.`,
    '',
    `━━━━━━━━━━━━━━━━━━━━`,
    `💵 *Amount Paid:* ${inr(d.amount, true)}`,
    `💳 *Payment Mode:* ${methodLabel}`,
    `🔢 *Receipt Number:* ${receiptStr}`,
    d.transactionReference ? `🔖 *UTR / Reference:* ${d.transactionReference}` : '',
    `📅 *Payment Date:* ${dateStr}`,
    `━━━━━━━━━━━━━━━━━━━━`,
    '',
    `📊 *Current Fee Status:*`,
    isCleared
      ? `• Outstanding Due: ₹0 (All dues fully cleared! 🎉)`
      : `• Remaining Balance Due: ${inr(balanceNum, true)}`,
    d.advanceAmount && Number(d.advanceAmount) > 0 ? `• Advance Balance: ${inr(d.advanceAmount, true)}` : '',
    d.nextDueDate
      ? `🗓️ *Next Rent Due Date:* ${fmtDate(d.nextDueDate)}${d.nextDueAmount ? ` (${inr(d.nextDueAmount, true)})` : ''}`
      : '',
    '',
    d.pgPhone ? `📞 For billing queries or invoices, contact: ${d.pgPhone}` : '',
    '',
    `Thank you for staying with us at ${brand}! ✨`,
  ];

  return lines.filter(Boolean).join('\n');
}

export interface RentReminderData {
  businessName?: string | null;
  residentName: string;
  residentCode?: string | null;
  roomNumber?: string | null;
  bedLabel?: string | null;
  totalDue: number | string;
  overdueAmount?: number | string | null;
  dueDate?: string | null;
  oldestDueDate?: string | null;
  portalUrl?: string | null;
  upiId?: string | null;
  pgPhone?: string | null;
}

/** 3. Rent & Overdue Payment Reminder */
export function buildRentReminderWhatsAppMessage(d: RentReminderData): string {
  const brand = d.businessName || 'ZIPCO PG & Living';
  const resCode = d.residentCode ? ` (${d.residentCode})` : '';
  const isOverdue = Number(d.overdueAmount || 0) > 0;
  const roomStr = d.roomNumber ? `Room ${d.roomNumber}${d.bedLabel ? ` · Bed ${d.bedLabel}` : ''}` : '';

  const lines: string[] = [
    isOverdue
      ? `*⚠️ URGENT: Overdue Rent Notice — ${brand}*`
      : `*🔔 Rent Payment Reminder — ${brand}*`,
    '',
    `Dear ${d.residentName}${resCode},`,
    isOverdue
      ? `This is an urgent reminder that you have overdue fees pending at ${brand}. Kindly arrange payment immediately to avoid late penalties.`
      : `This is a gentle reminder regarding your upcoming / pending PG fee dues at ${brand}:`,
    '',
    `━━━━━━━━━━━━━━━━━━━━`,
    roomStr ? `🚪 *Allotted Room:* ${roomStr}` : '',
    `💰 *Total Outstanding Due:* ${inr(d.totalDue, true)}`,
    isOverdue && d.overdueAmount
      ? `⚠️ *Overdue Balance:* ${inr(d.overdueAmount, true)}${d.oldestDueDate ? ` (since ${fmtDate(d.oldestDueDate)})` : ''}`
      : '',
    d.dueDate ? `📅 *Due Date:* ${fmtDate(d.dueDate)}` : '',
    `━━━━━━━━━━━━━━━━━━━━`,
    '',
    `💳 *Payment Options:*`,
    `• Scan PG QR code or UPI at the front desk / warden office`,
    d.upiId ? `• Direct UPI ID: *${d.upiId}*` : '',
    d.portalUrl ? `• Pay via Resident Portal: ${d.portalUrl}` : '',
    `• Cash to authorized PG management`,
    '',
    `_If you have already paid in the last few hours, please reply with your payment screenshot or UTR number._`,
    '',
    d.pgPhone ? `📞 Contact: ${d.pgPhone}` : '',
    `Thank you!`,
    `*${brand} Management*`,
  ];

  return lines.filter(Boolean).join('\n');
}

export interface RoomTransferData {
  businessName?: string | null;
  residentName: string;
  residentCode?: string | null;
  oldRoom?: string | null;
  oldBed?: string | null;
  newRoom: string;
  newBed: string;
  effectiveDate?: string | null;
  monthlyRent?: number | string | null;
  pgPhone?: string | null;
}

/** 4. Room Transfer & Bed Swap Confirmation */
export function buildRoomTransferWhatsAppMessage(d: RoomTransferData): string {
  const brand = d.businessName || 'ZIPCO PG & Living';
  const resCode = d.residentCode ? ` (${d.residentCode})` : '';

  const lines: string[] = [
    `*Room Transfer Confirmation — ${brand}* 🔄`,
    '',
    `Dear ${d.residentName}${resCode},`,
    `Your room transfer has been confirmed and updated in the system:`,
    '',
    `━━━━━━━━━━━━━━━━━━━━`,
    d.oldRoom ? `🚪 *Previous Allotment:* Room ${d.oldRoom}${d.oldBed ? ` · Bed ${d.oldBed}` : ''}` : '',
    `✨ *New Room Allotment:* Room ${d.newRoom} · Bed ${d.newBed}`,
    `📅 *Effective Date:* ${d.effectiveDate ? fmtDate(d.effectiveDate) : 'Immediate'}`,
    d.monthlyRent != null ? `💵 *Updated Monthly Rent:* ${inr(d.monthlyRent, true)}` : '',
    `━━━━━━━━━━━━━━━━━━━━`,
    '',
    `Please ensure your personal belongings are shifted smoothly. For key collection or room assistance, contact the warden/manager.`,
    '',
    d.pgPhone ? `📞 PG Contact: ${d.pgPhone}` : '',
    `Best regards,`,
    `*${brand} Management*`,
  ];

  return lines.filter(Boolean).join('\n');
}

export interface CheckoutMessageData {
  businessName?: string | null;
  residentName: string;
  residentCode?: string | null;
  roomNumber?: string | null;
  checkoutDate?: string | null;
  depositRefund?: number | string | null;
  outstandingDues?: number | string | null;
  pgPhone?: string | null;
}

/** 5. Checkout & Deposit Settlement */
export function buildCheckoutWhatsAppMessage(d: CheckoutMessageData): string {
  const brand = d.businessName || 'ZIPCO PG & Living';
  const resCode = d.residentCode ? ` (${d.residentCode})` : '';
  const dues = Number(d.outstandingDues || 0);

  const lines: string[] = [
    `*Checkout & Deposit Settlement — ${brand}* 🚪`,
    '',
    `Dear ${d.residentName}${resCode},`,
    `Your checkout from ${brand} has been formally completed:`,
    '',
    `━━━━━━━━━━━━━━━━━━━━`,
    d.roomNumber ? `🚪 *Room Vacated:* Room ${d.roomNumber}` : '',
    `📅 *Checkout Date:* ${d.checkoutDate ? fmtDate(d.checkoutDate) : fmtDate(new Date().toISOString())}`,
    d.depositRefund != null ? `💵 *Security Deposit Refunded:* ${inr(d.depositRefund, true)}` : '',
    dues > 0
      ? `⚠️ *Remaining Dues:* ${inr(dues, true)}`
      : `✅ *Settlement Status:* All dues fully cleared`,
    `━━━━━━━━━━━━━━━━━━━━`,
    '',
    `Thank you for being part of our community. We wish you all the very best in your journey ahead! 🌟`,
    '',
    d.pgPhone ? `📞 PG Management: ${d.pgPhone}` : '',
    `Warm regards,`,
    `*${brand} Team*`,
  ];

  return lines.filter(Boolean).join('\n');
}

export interface CredentialsMessageData {
  businessName?: string | null;
  residentName: string;
  residentCode?: string | null;
  phone: string;
  portalUrl: string;
  password?: string | null;
  pgPhone?: string | null;
}

/** 6. Resident Portal Login Credentials */
export function buildCredentialsWhatsAppMessage(d: CredentialsMessageData): string {
  const brand = d.businessName || 'ZIPCO PG & Living';

  const lines: string[] = [
    `*Resident Portal Access — ${brand}* 🔑`,
    '',
    `Hello ${d.residentName}!`,
    `Your Resident Portal account is active. You can check your room details, view rent receipts, food menus, notices, and raise complaints:`,
    '',
    `━━━━━━━━━━━━━━━━━━━━`,
    d.residentCode ? `🆔 *Resident Unique ID:* ${d.residentCode}` : '',
    `🌐 *Login URL:* ${d.portalUrl}`,
    `📱 *Login ID (Mobile):* ${d.phone}`,
    d.password ? `🔑 *Portal Password:* ${d.password}` : '',
    `━━━━━━━━━━━━━━━━━━━━`,
    '',
    `Please log in to verify your stay details.`,
    d.pgPhone ? `📞 For support, call: ${d.pgPhone}` : '',
    '',
    `*${brand} Management*`,
  ];

  return lines.filter(Boolean).join('\n');
}

