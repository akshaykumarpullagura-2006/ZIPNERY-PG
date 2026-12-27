import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, MessageCircle, Pencil, X } from 'lucide-react';
import { useAsync, useMutation } from '../../../lib/hooks';
import { fmtDate, inr } from '../../../lib/format';
import { Async, Avatar, Badge, Button, Card, Drawer, ErrorBanner, Field, Input, Select, Textarea } from '../../../components/ui';
import { ResidentDocuments } from '../../files/components/ResidentDocuments';
import { listAdmissionCharges, reviewAdmission, setResidentPortalPassword, updatePendingAdmissionTerms } from '../api';
import { formatResidentCode, type AdmissionCharge, type AdmissionRow } from '../types';
import { getResidentPortalUrl } from '../../../lib/portals';
import { buildWelcomeWhatsAppMessage, openWhatsApp } from '../../../lib/whatsapp';

export function AdmissionDrawer({ row, canApprove, onClose, onDone }: {
  row: AdmissionRow | null;
  /** Only owners approve; managers see "Waiting for the owner’s approval". */
  canApprove: boolean;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const [notes, setNotes] = useState('');
  const [portalPass, setPortalPass] = useState('');
  const [createdCreds, setCreatedCreds] = useState<{ password: string; copied: boolean } | null>(null);
  const [editingTerms, setEditingTerms] = useState(false);
  const [terms, setTerms] = useState({
    admissionDate: '',
    monthlyRent: '0',
    securityDeposit: '0',
    setupFee: '0',
    monthsPaying: '1',
    messIncluded: true,
  });

  useEffect(() => {
    if (!row) return;
    setEditingTerms(false);
    setTerms({
      admissionDate: row.admission_date,
      monthlyRent: String(row.monthly_rent ?? 0),
      securityDeposit: String(row.security_deposit ?? 0),
      setupFee: String(row.setup_fee ?? 0),
      monthsPaying: String(row.months_paying ?? 1),
      messIncluded: Boolean(row.mess_included),
    });
  }, [row?.id, row?.admission_date, row?.monthly_rent, row?.security_deposit, row?.setup_fee, row?.months_paying, row?.mess_included]);

  const parsedMonths = Math.min(60, Math.max(1, Math.floor(Number(terms.monthsPaying) || 1)));
  const parsedTerms = {
    admissionDate: terms.admissionDate,
    monthlyRent: Math.max(0, Number(terms.monthlyRent) || 0),
    securityDeposit: Math.max(0, Number(terms.securityDeposit) || 0),
    setupFee: Math.max(0, Number(terms.setupFee) || 0),
    monthsPaying: parsedMonths,
    messIncluded: terms.messIncluded,
  };

  const termsDirty = Boolean(
    row &&
      (terms.admissionDate !== row.admission_date ||
        parsedTerms.monthlyRent !== Number(row.monthly_rent) ||
        parsedTerms.securityDeposit !== Number(row.security_deposit) ||
        parsedTerms.setupFee !== Number(row.setup_fee) ||
        parsedTerms.monthsPaying !== Number(row.months_paying ?? 1) ||
        terms.messIncluded !== Boolean(row.mess_included)),
  );

  const saveTermsMutation = useMutation(async () => {
    if (!row) return;
    await updatePendingAdmissionTerms(row.id, parsedTerms);
  });

  const m = useMutation(async (decision: 'approve' | 'reject') => {
    if (!row) return;
    if (decision === 'approve' && termsDirty) {
      await updatePendingAdmissionTerms(row.id, parsedTerms);
    }
    return reviewAdmission(row.id, decision, notes || null);
  });
  const portalMutation = useMutation(async (password: string) => {
    if (!row) return;
    await setResidentPortalPassword({
      residentId: row.residents.id,
      phone: row.residents.phone,
      email: row.residents.email || undefined,
      fullName: row.residents.full_name,
      password,
    });
    setCreatedCreds({ password, copied: false });
    onDone('Resident portal password saved and access activated!');
  });

  const charges = useAsync(
    () => (row && row.status !== 'pending_review' ? listAdmissionCharges(row.id) : Promise.resolve([] as AdmissionCharge[])),
    [row?.id, row?.status],
  );
  if (!row) return null;
  const r = row.residents;
  const pending = row.status === 'pending_review';
  const effectiveMonths = pending ? parsedTerms.monthsPaying : Math.max(1, Number(row.months_paying ?? 1));
  const effectiveRentTotal = (pending ? parsedTerms.monthlyRent : Number(row.monthly_rent)) * effectiveMonths;
  const total = pending
    ? effectiveRentTotal + parsedTerms.securityDeposit + parsedTerms.setupFee
    : effectiveRentTotal + Number(row.security_deposit) + Number(row.setup_fee);
  const decide = async (decision: 'approve' | 'reject', msg: string) => {
    if ((await m.run(decision)) !== undefined) {
      onDone(msg);
      onClose();
    }
  };

  const defaultPassword = `Pass${(r.phone || '1234').replace(/\D/g, '').slice(-4)}!`;
  const portalUrl = getResidentPortalUrl();

  const footer = pending && canApprove ? (
    <>
      <Button variant="danger" busy={m.busy} onClick={() => decide('reject', 'Admission rejected')}>
        <X className="size-4" />
        Reject
      </Button>
      <Button variant="success" busy={m.busy} onClick={() => decide('approve', 'Admission approved — bed allocated and charges created')}>
        <Check className="size-4" />
        Approve & allocate bed
      </Button>
    </>
  ) : undefined;

  const residentCode = formatResidentCode(r);

  const summary: [string, string][] = [
    ['Resident Unique ID', residentCode],
    ['Building', row.buildings.name],
    ['Floor', row.floors.name ?? ''],
    ['Room / Bed', `Room ${row.rooms.room_number} / ${row.beds.bed_label}`],
    ['Admission date', fmtDate(pending ? parsedTerms.admissionDate : row.admission_date)],
    ['Rent (monthly)', inr(pending ? parsedTerms.monthlyRent : row.monthly_rent)],
    ['Billing duration', `${effectiveMonths} ${effectiveMonths === 1 ? 'month (Monthly)' : 'months'} · ${inr(effectiveRentTotal)}`],
    ['Security deposit', inr(pending ? parsedTerms.securityDeposit : row.security_deposit)],
    ['Setup fee', inr(pending ? parsedTerms.setupFee : row.setup_fee)],
    ['Mess', (pending ? parsedTerms.messIncluded : row.mess_included) ? 'Included' : 'Not included'],
    ['Occupation', r.occupation ?? '—'],
    ['ID (last 4)', r.id_number_last4 ? `XXXX ${r.id_number_last4}` : '—'],
    ['Source', row.source ?? '—'],
  ];

  return (
    <Drawer open onClose={onClose} title="Admission details" wide footer={footer}>
      <div className="flex items-center gap-4">
        <Avatar name={r.full_name} size={56} />
        <div>
          <p className="text-lg font-semibold flex items-center gap-2 flex-wrap">
            {r.full_name}
            <span className="font-mono text-xs font-bold text-[#343B2B] bg-[#EBF0E6] px-2 py-0.5 rounded-md border border-[#CAD7BF]">
              {residentCode}
            </span>
          </p>
          <p className="text-[13px] text-muted">
            {r.phone}
            {r.email ? ` · ${r.email}` : ''}
          </p>
          <div className="mt-1 flex items-center gap-2 flex-wrap">
            <Badge status={row.status}>{pending ? 'Pending approval' : undefined}</Badge>
            {row.status === 'approved' && (
              <button
                type="button"
                onClick={() => {
                  const welcomeText = buildWelcomeWhatsAppMessage({
                    businessName: row.buildings.name,
                    residentName: r.full_name,
                    residentCode,
                    phone: r.phone,
                    buildingName: row.buildings.name,
                    roomNumber: row.rooms.room_number,
                    bedLabel: row.beds.bed_label,
                    admissionDate: row.admission_date,
                    monthlyRent: row.monthly_rent,
                    securityDeposit: row.security_deposit,
                    messIncluded: row.mess_included,
                    portalUrl,
                  });
                  openWhatsApp(r.phone, welcomeText);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#25D366] hover:bg-[#1EBE5D] text-white text-[11px] font-bold shadow-xs cursor-pointer transition-all active:scale-[0.98]"
                title="Send official admission welcome message via WhatsApp"
              >
                <MessageCircle className="size-3.5" />
                <span>Send Welcome WhatsApp</span>
              </button>
            )}
          </div>
        </div>
      </div>
      <ErrorBanner error={m.error || saveTermsMutation.error} />
      <Card
        title="Request summary"
        action={
          pending && canApprove ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setEditingTerms((v) => !v)}
            >
              <Pencil className="size-3.5" aria-hidden />
              {editingTerms ? 'Done' : 'Edit money & terms'}
            </Button>
          ) : undefined
        }
      >
        {editingTerms && pending && canApprove ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Monthly rent (₹)">
                {(id) => (
                  <Input
                    id={id}
                    type="number"
                    min="0"
                    value={terms.monthlyRent}
                    onChange={(e) => setTerms({ ...terms, monthlyRent: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Security deposit (₹)">
                {(id) => (
                  <Input
                    id={id}
                    type="number"
                    min="0"
                    value={terms.securityDeposit}
                    onChange={(e) => setTerms({ ...terms, securityDeposit: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Setup fee (₹)">
                {(id) => (
                  <Input
                    id={id}
                    type="number"
                    min="0"
                    value={terms.setupFee}
                    onChange={(e) => setTerms({ ...terms, setupFee: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Admission date">
                {(id) => (
                  <Input
                    id={id}
                    type="date"
                    value={terms.admissionDate}
                    onChange={(e) => setTerms({ ...terms, admissionDate: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Billing duration (months)">
                {(id) => (
                  <Select
                    id={id}
                    value={['1', '2', '3', '6', '12'].includes(terms.monthsPaying) ? terms.monthsPaying : 'custom'}
                    onChange={(e) =>
                      setTerms({
                        ...terms,
                        monthsPaying: e.target.value === 'custom' ? '4' : e.target.value,
                      })
                    }
                  >
                    <option value="1">1 month (Monthly)</option>
                    <option value="2">2 months</option>
                    <option value="3">3 months</option>
                    <option value="6">6 months</option>
                    <option value="12">12 months</option>
                    <option value="custom">Custom months</option>
                  </Select>
                )}
              </Field>
              {!['1', '2', '3', '6', '12'].includes(terms.monthsPaying) && (
                <Field label="Custom months (1–60)">
                  {(id) => (
                    <Input
                      id={id}
                      type="number"
                      min="1"
                      max="60"
                      value={terms.monthsPaying}
                      onChange={(e) => setTerms({ ...terms, monthsPaying: e.target.value })}
                    />
                  )}
                </Field>
              )}
            </div>
            <label className="inline-flex items-center gap-2 text-[13px] font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={terms.messIncluded}
                onChange={(e) => setTerms({ ...terms, messIncluded: e.target.checked })}
                className="size-4 accent-[#343B2B] rounded cursor-pointer"
              />
              Mess included
            </label>
            <div className="flex items-center justify-between pt-2 border-t border-line gap-3">
              <p className="text-[12px] text-muted">
                Updated total: <strong className="text-ink tabular">{inr(total)}</strong>
              </p>
              <Button
                size="sm"
                busy={saveTermsMutation.busy}
                disabled={!termsDirty || !terms.admissionDate}
                onClick={async () => {
                  if ((await saveTermsMutation.run()) !== undefined) {
                    setEditingTerms(false);
                    onDone('Admission terms updated');
                  }
                }}
              >
                Save changes
              </Button>
            </div>
          </div>
        ) : (
          <dl className="grid grid-cols-2 gap-y-2 text-[13px]">
            {summary.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {pending && !editingTerms && (
          <p className="text-[12px] text-muted mt-3">
            On approval: {effectiveMonths} {effectiveMonths === 1 ? 'month' : 'months'} rent ({inr(effectiveRentTotal)}) + deposit + setup fee = {inr(total)} is billed.
          </p>
        )}
      </Card>
      <Card title="KYC documents">
        <ResidentDocuments residentId={r.id} canEdit={row.status !== 'rejected'} />
      </Card>
      {!pending && (
        <Card title="Charges">
          <Async state={charges}>
            {(cs) =>
              cs.length === 0 ? (
                <p className="text-[13px] text-muted">No charges.</p>
              ) : (
                <ul className="divide-y divide-line text-[13px]">
                  {cs.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 py-2">
                      <span className="flex-1">{c.description}</span>
                      <span className="tabular">{inr(c.amount)}</span>
                      <Badge status={c.status} />
                    </li>
                  ))}
                </ul>
              )
            }
          </Async>
        </Card>
      )}
      {pending && canApprove && (
        <Field label="Review notes (optional)">
          {(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. KYC verified in person" />}
        </Field>
      )}
      {pending && !canApprove && <p className="text-[13px] text-muted">Waiting for the owner’s approval.</p>}
      
      {/* Resident Portal Access Card */}
      {row.status === 'approved' && (
        <Card title="Resident Portal Access & Password">
          <div className="space-y-3 text-[13px]">
            {createdCreds ? (
              <div className="p-3.5 rounded-xl bg-ok-bg/50 border border-ok/30 space-y-2.5">
                <div className="flex items-center gap-2 text-ok font-semibold">
                  <Check className="size-4" />
                  Portal Access Saved Live!
                </div>
                <div className="bg-white p-2.5 rounded-lg border border-line font-mono text-xs space-y-1">
                  <div>Portal: <b>{portalUrl}</b></div>
                  <div>Mobile (Login ID): <b>{r.phone}</b></div>
                  <div>Password: <b className="text-brand-700">{createdCreds.password}</b></div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    className="flex-1 bg-brand-600 hover:bg-brand-700 text-white"
                    onClick={() => {
                      navigator.clipboard.writeText(
                        `Resident Portal Login: ${portalUrl}\nMobile: ${r.phone}\nPassword: ${createdCreds.password}`
                      );
                      setCreatedCreds({ ...createdCreds, copied: true });
                    }}
                  >
                    {createdCreds.copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    {createdCreds.copied ? 'Copied!' : 'Copy Login Details'}
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      const welcomeText = buildWelcomeWhatsAppMessage({
                        businessName: row.buildings.name,
                        residentName: r.full_name,
                        residentCode,
                        phone: r.phone,
                        buildingName: row.buildings.name,
                        roomNumber: row.rooms.room_number,
                        bedLabel: row.beds.bed_label,
                        admissionDate: row.admission_date,
                        monthlyRent: row.monthly_rent,
                        securityDeposit: row.security_deposit,
                        messIncluded: row.mess_included,
                        portalUrl,
                        password: createdCreds.password,
                      });
                      openWhatsApp(r.phone, welcomeText);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-[#25D366] hover:bg-[#1EBE5D] text-white text-xs font-semibold cursor-pointer shadow-2xs"
                  >
                    <MessageCircle className="size-3.5" />
                    <span>Send Welcome WhatsApp</span>
                  </button>
                </div>
              </div>
            ) : r.user_id ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 rounded-lg bg-ok-bg text-ok">
                  <span className="font-medium">Active Portal Account</span>
                  <Badge status="active">Login Enabled</Badge>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    placeholder="Enter new password"
                    value={portalPass}
                    onChange={(e) => setPortalPass(e.target.value)}
                    className="h-8 text-xs font-mono"
                  />
                  <Button
                    size="sm"
                    busy={portalMutation.busy}
                    onClick={() => portalMutation.run(portalPass.trim() || defaultPassword)}
                  >
                    Reset Password
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-muted text-xs">
                  This resident does not have portal access yet. Enter or generate a password below to enable their login to the <b>Resident Portal</b>.
                </p>
                <div className="flex gap-2 items-center">
                  <Input
                    placeholder="Enter or generate password"
                    value={portalPass || defaultPassword}
                    onChange={(e) => setPortalPass(e.target.value)}
                    className="h-9 text-xs font-mono"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
                      let code = '';
                      for (let i = 0; i < 6; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
                      setPortalPass(`Zip@${code}`);
                    }}
                  >
                    Random
                  </Button>
                </div>
                <ErrorBanner error={portalMutation.error} />
                <Button
                  size="sm"
                  busy={portalMutation.busy}
                  className="w-full bg-brand-600 hover:bg-brand-700 text-white"
                  onClick={() => portalMutation.run(portalPass.trim() || defaultPassword)}
                >
                  <KeyRound className="size-3.5" />
                  Grant Portal Access & Save Password
                </Button>
              </div>
            )}
          </div>
        </Card>
      )}
      {row.review_notes && <p className="text-[13px] text-muted">Review notes: {row.review_notes}</p>}
    </Drawer>
  );
}
