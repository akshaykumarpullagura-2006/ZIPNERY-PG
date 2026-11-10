/** Overview tab of the resident drawer: rent/outstanding/check-in tiles and personal details + portal credentials. */
import { useState } from 'react';
import { Bell, KeyRound, MessageCircle, Copy, Check, Pencil, ArrowLeftRight, Sparkles } from 'lucide-react';
import { fmtDate, inr, label } from '../../../lib/format';
import { Button, Confirm, Field, Input } from '../../../components/ui';
import { setResidentPassword } from '../../auth/api';
import { formatResidentCode, type ResidentDetails, type ResidentRow } from '../types';
import { getResidentPortalUrl } from '../../../lib/portals';
import {
  buildCredentialsWhatsAppMessage,
  buildRentReminderWhatsAppMessage,
  buildWelcomeWhatsAppMessage,
  getWhatsAppUrl,
  openWhatsApp,
} from '../../../lib/whatsapp';

export function ResidentOverview({
  r,
  details: x,
  onEditRent,
  onTransfer,
}: {
  r: ResidentRow;
  details: ResidentDetails;
  onEditRent?: () => void;
  onTransfer?: () => void;
}) {
  const [openPassModal, setOpenPassModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedReminder, setCopiedReminder] = useState(false);

  const residentCode = formatResidentCode(r);

  const facts: [string, string | null][] = [
    ['Resident Unique ID', residentCode],
    ['Email', x.email],
    ['Gender', label(x.gender)],
    ['Date of birth', fmtDate(x.date_of_birth)],
    ['Occupation', x.occupation],
    ['Emergency contact', [x.emergency_contact_name, x.emergency_contact_phone].filter(Boolean).join(' · ')],
    ['ID (last 4)', x.id_number_last4 ? `XXXX ${x.id_number_last4}` : null],
    ['Portal Status', r.has_login ? 'Activated' : 'Ready to activate'],
  ];

  const portalUrl = getResidentPortalUrl();

  const handleSetPassword = async () => {
    if (!newPassword || newPassword.length < 6) return;
    setBusy(true);
    setMsg(null);
    try {
      await setResidentPassword({
        residentId: r.id,
        phone: r.phone,
        email: x.email || undefined,
        fullName: r.full_name,
        password: newPassword,
      });
      setMsg(`Unique portal password updated for ${r.full_name}!`);
      setOpenPassModal(false);
      setNewPassword('');
    } catch (err: unknown) {
      setMsg(`Error: ${err instanceof Error ? err.message : 'Could not update password'}`);
    } finally {
      setBusy(false);
    }
  };

  const shareText = buildCredentialsWhatsAppMessage({
    businessName: r.building_name || 'ZIPCO PG & Living',
    residentName: r.full_name,
    residentCode,
    phone: r.phone,
    portalUrl,
  });
  const waUrl = getWhatsAppUrl(r.phone, shareText);

  const rentReminderMsg = buildRentReminderWhatsAppMessage({
    businessName: r.building_name || 'ZIPCO PG & Living',
    residentName: r.full_name,
    residentCode,
    roomNumber: r.room_number,
    bedLabel: r.bed_label,
    totalDue: r.outstanding,
    portalUrl,
  });

  const welcomeMsg = buildWelcomeWhatsAppMessage({
    businessName: r.building_name || 'ZIPCO PG & Living',
    residentName: r.full_name,
    residentCode,
    phone: r.phone,
    buildingName: r.building_name,
    roomNumber: r.room_number,
    bedLabel: r.bed_label,
    monthlyRent: r.monthly_rent,
    admissionDate: r.admission_date,
    portalUrl,
  });

  const copyCredentials = () => {
    navigator.clipboard.writeText(shareText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-lg border border-line p-3">
          <div className="flex items-center justify-between">
            <p className="text-[12px] text-muted">Monthly rent</p>
            {onEditRent && r.status === 'active' && (
              <button
                type="button"
                onClick={onEditRent}
                className="text-[11px] font-semibold text-brand-700 hover:underline flex items-center gap-0.5 cursor-pointer"
                title="Change agreed monthly rent"
              >
                <Pencil className="size-2.5" />
                <span>Change</span>
              </button>
            )}
          </div>
          <p className="font-semibold tabular text-sm mt-0.5">{inr(r.monthly_rent)}</p>
        </div>
        <div className="rounded-lg border border-line p-3">
          <p className="text-[12px] text-muted">Paid status</p>
          <p className={`font-semibold tabular ${Number(r.outstanding) > 0 ? 'text-bad' : 'text-ok'}`}>
            {Number(r.outstanding) > 0 ? `Not Paid (${inr(r.outstanding)})` : 'Paid'}
          </p>
        </div>
        <div className="rounded-lg border border-line p-3">
          <div className="flex items-center justify-between">
            <p className="text-[12px] text-muted">Check-in</p>
            {onTransfer && r.status === 'active' && r.building_id && (
              <button
                type="button"
                onClick={onTransfer}
                className="text-[11px] font-semibold text-amber-700 hover:underline flex items-center gap-0.5 cursor-pointer"
                title="Transfer to vacant bed or swap beds"
              >
                <ArrowLeftRight className="size-2.5" />
                <span>Swap</span>
              </button>
            )}
          </div>
          <p className="font-semibold text-sm mt-0.5">{fmtDate(r.admission_date)}</p>
        </div>
      </div>

      {Number(r.outstanding) > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="size-4 text-amber-700" />
              <h3 className="text-sm font-semibold text-amber-900">Fee Payment Reminder</h3>
            </div>
            <span className="text-xs font-bold text-bad">
              {inr(r.outstanding)} Pending
            </span>
          </div>
          <p className="text-[12px] text-amber-800">
            This resident has pending fee dues. You can send a reminder directly via WhatsApp or copy the message.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={getWhatsAppUrl(r.phone, rentReminderMsg)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors cursor-pointer h-8 px-3 text-[13px] bg-ok text-white hover:brightness-110"
            >
              <MessageCircle className="size-3.5" />
              Send WhatsApp Reminder
            </a>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                navigator.clipboard.writeText(rentReminderMsg);
                setCopiedReminder(true);
                setTimeout(() => setCopiedReminder(false), 2000);
              }}
            >
              {copiedReminder ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
              {copiedReminder ? 'Copied' : 'Copy reminder text'}
            </Button>
          </div>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-y-2 text-[13px]">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right">{v || '—'}</dd>
          </div>
        ))}
      </dl>

      {/* Resident Portal Access Card */}
      <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="size-4 text-brand-700" />
            <h3 className="text-sm font-semibold text-brand-900">Resident Portal Access</h3>
          </div>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-brand-100 text-brand-800">
            Resident App
          </span>
        </div>

        <div className="text-[13px] space-y-1">
          <p className="text-ink">
            <span className="text-muted">Login ID (Mobile):</span> <strong className="font-mono">{r.phone}</strong>
          </p>
          <p className="text-muted text-[12px]">
            Residents use their registered mobile number as User ID and a unique password to sign in.
          </p>
        </div>

        {msg && <p className="text-xs text-ok font-medium">{msg}</p>}

        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setNewPassword('Res#' + Math.floor(1000 + Math.random() * 9000));
              setOpenPassModal(true);
            }}
          >
            <KeyRound className="size-3.5" />
            Set Unique Password
          </Button>

          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors cursor-pointer h-8 px-3 text-[13px] bg-ok text-white hover:brightness-110"
            title="Send portal credentials on WhatsApp"
          >
            <MessageCircle className="size-3.5" />
            Send Login Credentials
          </a>

          <button
            type="button"
            onClick={() => openWhatsApp(r.phone, welcomeMsg)}
            className="inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors cursor-pointer h-8 px-3 text-[13px] bg-[#EBF0E6] text-[#343B2B] hover:bg-[#CAD7BF] border border-[#CAD7BF]"
            title="Send full admission welcome message via WhatsApp"
          >
            <Sparkles className="size-3.5 text-[#343B2B]" />
            Send Welcome WhatsApp
          </button>

          <Button size="sm" variant="ghost" onClick={copyCredentials}>
            {copied ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
            {copied ? 'Copied' : 'Copy info'}
          </Button>
        </div>
      </div>

      <Confirm
        open={openPassModal}
        title={`Set Unique Password for ${r.full_name}`}
        body="Assign a unique login password for this resident. They can use their mobile number and this password to log in to the Resident Portal."
        confirmLabel="Save Unique Password"
        busy={busy}
        onConfirm={handleSetPassword}
        onClose={() => setOpenPassModal(false)}
      >
        <Field label="Unique Password" required hint="At least 6 characters">
          {(id) => (
            <div className="flex gap-2">
              <Input
                id={id}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter or generate unique password"
              />
              <button
                type="button"
                onClick={() => setNewPassword('Res#' + Math.floor(1000 + Math.random() * 9000))}
                className="px-2.5 py-1 text-xs font-medium bg-brand-50 text-brand-700 border border-brand-200 rounded-lg hover:bg-brand-100"
              >
                Generate
              </button>
            </div>
          )}
        </Field>
      </Confirm>
    </div>
  );
}
