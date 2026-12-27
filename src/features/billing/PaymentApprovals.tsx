/**
 * Payment Approvals (`/owner/payment-approvals`, `/manager/payment-approvals`):
 *   - Upload / update the PG's Payment QR code and UPI ID (shown to residents in Pay Bill).
 *   - Review resident-submitted payment screenshots, inspect signed proof images,
 *     and Approve (atomically records payment + allocates dues + issues receipt) or Reject.
 */
import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Clock, Eye, QrCode, Upload, X } from 'lucide-react';
import { useAsync, useMutation } from '../../lib/hooks';
import { fmtDate, fmtDateTime, inr, label } from '../../lib/format';
import {
  Async,
  Avatar,
  Badge,
  Button,
  Card,
  Drawer,
  Empty,
  ErrorBanner,
  Field,
  Input,
  PageHeader,
  Table,
  Tabs,
  Td,
  Toast,
} from '../../components/ui';
import { useAuth } from '../access/useAuth';
import { useBuilding } from '../access/useBuilding';
import { NOTIFICATIONS_UPDATED_EVENT } from '../communication/notificationCounts';
import {
  getPaymentProofUrl,
  getTenantPaymentQr,
  listPaymentSubmissions,
  reviewPaymentSubmission,
  updateTenantPaymentQr,
  uploadTenantPaymentQr,
} from './api';
import type { PaymentSubmissionRow } from './types';

type Tab = 'pending' | 'approved' | 'rejected' | 'all';

export default function PaymentApprovals() {
  const { staff, access } = useAuth();
  const { buildingId } = useBuilding();
  const tenantId = staff?.tenant_id || access?.owned_tenant?.tenant_id || access?.memberships?.[0]?.tenant_id || '';

  const [tab, setTab] = useState<Tab>('pending');
  const [toast, setToast] = useState<string | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [inspectRow, setInspectRow] = useState<PaymentSubmissionRow | null>(null);
  const [rejectRow, setRejectRow] = useState<PaymentSubmissionRow | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const st = useAsync(() => listPaymentSubmissions(buildingId), [buildingId]);
  const qrState = useAsync(() => (tenantId ? getTenantPaymentQr(tenantId) : Promise.resolve(null)), [tenantId]);

  const rows = st.data ?? [];
  const pendingRows = rows.filter((r) => r.status === 'pending');
  const approvedRows = rows.filter((r) => r.status === 'approved');
  const pendingCount = pendingRows.length;
  const pendingTotal = pendingRows.reduce((s, r) => s + Number(r.amount || 0), 0);
  const approvedTotal = approvedRows.reduce((s, r) => s + Number(r.amount || 0), 0);
  const filtered = tab === 'all' ? rows : rows.filter((r) => r.status === tab);

  const decide = useMutation(async (id: string, decision: 'approve' | 'reject', note?: string | null) => {
    await reviewPaymentSubmission(id, decision, note);
    setToast(decision === 'approve' ? 'Payment approved and receipt issued.' : 'Payment proof rejected.');
    setInspectRow(null);
    setRejectRow(null);
    setRejectNote('');
    window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT));
    await st.reload();
  });

  return (
    <div>
      {toast && <Toast message={toast} onDone={() => setToast(null)} />}
      <PageHeader
        title="Payment Approvals"
        subtitle="Review resident payment screenshots, approve payments to issue receipts, and manage your PG payment QR."
        actions={
          <Button
            onClick={() => setQrOpen(true)}
            className="bg-white border border-[#DED6CB] text-[#30271F] hover:bg-[#F5F0E8] shadow-xs"
          >
            <QrCode className="size-4 text-[#343B2B]" aria-hidden />
            {qrState.data?.payment_qr_url ? 'Update Payment QR' : 'Setup Payment QR'}
          </Button>
        }
      />

      {decide.error && <ErrorBanner error={decide.error} />}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
        <div className="rounded-2xl border border-[#DED6CB] bg-white p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#77736B]">Pending Approval</p>
            <p className="text-[22px] font-bold text-[#30271F] tabular mt-0.5">{inr(pendingTotal, true)}</p>
            <p className="text-[12px] text-[#77736B] mt-0.5">{pendingCount} awaiting review</p>
          </div>
          <span className="size-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 grid place-items-center shrink-0">
            <Clock className="size-5" aria-hidden />
          </span>
        </div>
        <div className="rounded-2xl border border-[#DED6CB] bg-white p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#77736B]">Approved</p>
            <p className="text-[22px] font-bold text-[#2F6B27] tabular mt-0.5">{inr(approvedTotal, true)}</p>
            <p className="text-[12px] text-[#77736B] mt-0.5">{approvedRows.length} receipts issued</p>
          </div>
          <span className="size-10 rounded-xl bg-[#EBF0E6] border border-[#CAD7BF] text-[#2F6B27] grid place-items-center shrink-0">
            <CheckCircle2 className="size-5" aria-hidden />
          </span>
        </div>
        <button
          type="button"
          onClick={() => setQrOpen(true)}
          className="rounded-2xl border border-[#DED6CB] bg-white hover:bg-[#FAF8F5] p-4 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
        >
          <div className="min-w-0">
            <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[#77736B]">PG Payment QR Scanner</p>
            <p className="text-[15px] font-semibold text-[#30271F] mt-1 truncate">
              {qrState.data?.payment_qr_url ? 'QR Scanner Active' : 'Upload QR Scanner'}
            </p>
            <p className="text-[12px] text-[#343B2B] font-medium mt-0.5 truncate">
              {qrState.data?.payment_upi_id || (qrState.data?.payment_qr_url ? 'Click to update QR / UPI' : 'Click to upload QR for residents →')}
            </p>
          </div>
          {qrState.data?.payment_qr_url ? (
            <img
              src={qrState.data.payment_qr_url}
              alt="PG Payment QR"
              className="size-12 rounded-xl border border-[#DED6CB] object-contain bg-white p-0.5 shrink-0"
            />
          ) : (
            <span className="size-10 rounded-xl bg-[#F5F0E8] border border-[#DED6CB] text-[#343B2B] grid place-items-center shrink-0">
              <QrCode className="size-5" aria-hidden />
            </span>
          )}
        </button>
      </div>

      <div className="mb-4">
        <Tabs
          tabs={[
            { id: 'pending', label: `Pending (${pendingCount})` },
            { id: 'approved', label: 'Approved' },
            { id: 'rejected', label: 'Rejected' },
            { id: 'all', label: 'All' },
          ]}
          value={tab}
          onChange={(id) => setTab(id as Tab)}
        />
      </div>

      <Async state={st}>
        {() =>
          filtered.length === 0 ? (
            <Empty title={tab === 'pending' ? 'No pending payment approvals' : 'No submissions in this tab'}>
              When residents pay via your QR code and attach a screenshot, their submissions will appear here for approval.
            </Empty>
          ) : (
            <Card>
              <Table head={['Resident', 'Building', 'Amount', 'Method / UTR', 'Paid on', 'Status', 'Actions']}>
                {filtered.map((r) => {
                  const resName = r.residents?.full_name ?? 'Resident';
                  return (
                    <tr key={r.id} className="hover:bg-[#FAF8F5] transition-colors">
                      <Td>
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar name={resName} size={36} />
                          <div className="min-w-0">
                            <p className="font-semibold text-[#30271F] truncate">{resName}</p>
                            <p className="text-[12px] text-[#77736B] truncate">
                              {r.residents?.resident_code ?? ''}
                              {r.residents?.phone ? ` · ${r.residents.phone}` : ''}
                            </p>
                          </div>
                        </div>
                      </Td>
                      <Td className="text-[#4A423B]">{r.buildings?.name ?? '—'}</Td>
                      <Td className="font-bold text-[#30271F] tabular text-[14px]">{inr(r.amount, true)}</Td>
                      <Td>
                        <div className="space-y-1">
                          <span className="inline-block text-[11px] font-semibold uppercase tracking-wide text-[#343B2B] bg-[#EBF0E6] px-2 py-0.5 rounded-md">
                            {r.payment_method === 'upi' ? 'UPI' : label(r.payment_method)}
                          </span>
                          <p className="text-[12px] font-mono text-[#77736B]">
                            {r.transaction_reference || 'No UTR'}
                          </p>
                        </div>
                      </Td>
                      <Td className="text-[#77736B] whitespace-nowrap">{fmtDate(r.paid_at)}</Td>
                      <Td>
                        <Badge status={r.status === 'approved' ? 'paid' : r.status === 'rejected' ? 'rejected' : 'pending'}>
                          {r.status === 'pending' ? 'Pending' : r.status === 'approved' ? 'Approved' : 'Rejected'}
                        </Badge>
                      </Td>
                      <Td className="text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="border border-[#DED6CB] bg-white hover:bg-[#F5F0E8] text-[#30271F]"
                            onClick={() => setInspectRow(r)}
                          >
                            <Eye className="size-3.5" aria-hidden />
                            {r.screenshot_path ? 'Proof' : 'Details'}
                          </Button>
                          {r.status === 'pending' && (
                            <>
                              <Button
                                size="sm"
                                className="bg-[#343B2B] hover:bg-[#252A1F] text-white"
                                busy={decide.busy}
                                onClick={() => void decide.run(r.id, 'approve')}
                              >
                                <Check className="size-3.5" aria-hidden />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                busy={decide.busy}
                                onClick={() => {
                                  setRejectRow(r);
                                  setRejectNote('');
                                }}
                              >
                                <X className="size-3.5" aria-hidden />
                                Reject
                              </Button>
                            </>
                          )}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </Table>
            </Card>
          )
        }
      </Async>

      {inspectRow && (
        <ProofInspectDrawer
          row={inspectRow}
          busy={decide.busy}
          onApprove={() => void decide.run(inspectRow.id, 'approve')}
          onReject={() => {
            setRejectRow(inspectRow);
            setRejectNote('');
            setInspectRow(null);
          }}
          onClose={() => setInspectRow(null)}
        />
      )}

      {rejectRow && (
        <Drawer
          open
          onClose={() => setRejectRow(null)}
          title={`Reject Payment · ${rejectRow.residents?.full_name ?? 'Resident'}`}
          footer={
            <div className="flex justify-end gap-2 w-full">
              <Button variant="ghost" onClick={() => setRejectRow(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                busy={decide.busy}
                onClick={() => void decide.run(rejectRow.id, 'reject', rejectNote.trim() || null)}
              >
                Confirm Reject
              </Button>
            </div>
          }
        >
          <div className="space-y-3 text-[13px]">
            <p className="text-ink-2">
              Rejecting <strong>{inr(rejectRow.amount, true)}</strong>
              {rejectRow.transaction_reference ? ` (Ref: ${rejectRow.transaction_reference})` : ''}. The resident will be notified.
            </p>
            <Field label="Reason (shown to resident)">
              {(id) => (
                <Input
                  id={id}
                  value={rejectNote}
                  onChange={(e) => setRejectNote(e.target.value)}
                  placeholder="e.g. UTR not found in bank statement"
                />
              )}
            </Field>
          </div>
        </Drawer>
      )}

      {qrOpen && tenantId && (
        <PaymentQrDrawer
          tenantId={tenantId}
          initialQr={qrState.data?.payment_qr_url ?? null}
          initialUpi={qrState.data?.payment_upi_id ?? null}
          onSaved={() => {
            setQrOpen(false);
            setToast('PG Payment QR updated.');
            void qrState.reload();
          }}
          onClose={() => setQrOpen(false)}
        />
      )}
    </div>
  );
}

function ProofInspectDrawer({
  row,
  busy,
  onApprove,
  onReject,
  onClose,
}: {
  row: PaymentSubmissionRow;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
  onClose: () => void;
}) {
  const urlState = useAsync(
    () => (row.screenshot_path ? getPaymentProofUrl(row.screenshot_path) : Promise.resolve(null)),
    [row.screenshot_path],
  );
  return (
    <Drawer
      open
      onClose={onClose}
      title="Payment Submission Details"
      footer={
        row.status === 'pending' ? (
          <div className="flex justify-end gap-2 w-full">
            <Button variant="danger" busy={busy} onClick={onReject}>
              Reject
            </Button>
            <Button busy={busy} onClick={onApprove}>
              Approve & Issue Receipt
            </Button>
          </div>
        ) : (
          <Button onClick={onClose}>Close</Button>
        )
      }
    >
      <div className="space-y-4 text-[13px]">
        <dl className="grid grid-cols-2 gap-y-2 rounded-xl border border-line p-4">
          <dt className="text-muted">Resident</dt>
          <dd className="text-right font-medium">{row.residents?.full_name ?? 'Resident'}</dd>
          <dt className="text-muted">Amount</dt>
          <dd className="text-right font-bold tabular">{inr(row.amount, true)}</dd>
          <dt className="text-muted">Method</dt>
          <dd className="text-right">{label(row.payment_method)}</dd>
          <dt className="text-muted">UTR / Reference</dt>
          <dd className="text-right font-mono">{row.transaction_reference ?? '—'}</dd>
          <dt className="text-muted">Paid on</dt>
          <dd className="text-right">{fmtDateTime(row.paid_at)}</dd>
          <dt className="text-muted">Status</dt>
          <dd className="text-right capitalize">{row.status}</dd>
          {row.notes && (
            <>
              <dt className="text-muted">Notes</dt>
              <dd className="text-right">{row.notes}</dd>
            </>
          )}
        </dl>

        {row.screenshot_path ? (
          <div className="rounded-xl border border-line p-3 bg-subtle/40">
            <p className="text-[12px] font-semibold text-ink-2 mb-2">Attached Screenshot</p>
            <Async state={urlState} rows={3}>
              {(url) =>
                url ? (
                  <a href={url} target="_blank" rel="noreferrer" className="block">
                    <img src={url} alt="Payment proof screenshot" className="max-h-96 mx-auto rounded-lg object-contain" />
                  </a>
                ) : null
              }
            </Async>
          </div>
        ) : (
          <p className="text-[12px] text-muted rounded-xl border border-line bg-subtle/40 p-3">
            Details were auto-extracted from the resident’s payment screenshot; the image was deleted immediately after reading and is not stored.
          </p>
        )}
      </div>
    </Drawer>
  );
}

export function PaymentQrDrawer({
  tenantId,
  initialQr,
  initialUpi,
  onSaved,
  onClose,
}: {
  tenantId: string;
  initialQr: string | null;
  initialUpi: string | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [upiId, setUpiId] = useState(initialUpi ?? '');
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(initialQr);

  useEffect(() => {
    return () => {
      if (preview && preview !== initialQr) URL.revokeObjectURL(preview);
    };
  }, [preview, initialQr]);

  const save = useMutation(async () => {
    let qrUrl = initialQr;
    if (qrFile) {
      qrUrl = await uploadTenantPaymentQr(tenantId, qrFile);
    }
    await updateTenantPaymentQr(qrUrl, upiId.trim() || null);
    onSaved();
  });

  return (
    <Drawer
      open
      onClose={onClose}
      title="PG Payment QR & UPI Settings"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button busy={save.busy} onClick={() => void save.run()}>
            Save QR Settings
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-[13px] text-ink-2">
          Upload your PG’s UPI QR code image and UPI ID. Residents will see this immediately when they tap{' '}
          <strong>Pay now</strong> in the Resident Portal.
        </p>

        <label className="block cursor-pointer">
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              if (!f) return;
              setQrFile(f);
              setPreview(URL.createObjectURL(f));
            }}
          />
          <div className="rounded-xl border-2 border-dashed border-line hover:border-brand-400 p-4 text-center">
            {preview ? (
              <div className="space-y-2">
                <img src={preview} alt="PG Payment QR preview" className="w-48 h-48 mx-auto object-contain rounded-lg" />
                <p className="text-[12px] text-brand-600 font-medium">Click to replace QR image</p>
              </div>
            ) : (
              <div className="space-y-1">
                <Upload className="size-6 text-muted mx-auto" aria-hidden />
                <p className="text-[13px] font-medium">Upload Payment QR Image</p>
                <p className="text-[11.5px] text-muted">PNG, JPG, or WEBP (max 5 MB)</p>
              </div>
            )}
          </div>
        </label>

        <Field label="UPI ID (optional)" hint="Residents can copy this UPI ID directly">
          {(id) => (
            <Input
              id={id}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. yvrpg@okicici"
            />
          )}
        </Field>

        {save.error && <ErrorBanner error={save.error} />}
      </div>
    </Drawer>
  );
}
