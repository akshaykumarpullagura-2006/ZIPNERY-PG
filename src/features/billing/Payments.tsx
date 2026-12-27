/**
 * Payments page: pending dues grouped by resident, payment history, and the actions
 * record payment / add charge / generate monthly rent / reverse (owner) / view receipt.
 */
import { useMemo, useState } from 'react';
import { AlertCircle, CalendarPlus, Download, Plus, QrCode, Receipt as ReceiptIcon, Search, Wallet } from 'lucide-react';
import { useAsync } from '../../lib/hooks';
import { downloadCsv, inr, isoDate } from '../../lib/format';
import { useAuth } from '../access/useAuth';
import { useBuilding } from '../access/useBuilding';
import { Async, Button, Card, Empty, Input, StatCard, Tabs, Toast } from '../../components/ui';
import { BuildingPicker } from '../../components/BuildingPicker';
import { SectionPromoBanner } from '../../components/SectionPromoBanner';
import { getTenantPaymentQr, listOpenCharges, listPayments } from './api';
import { PaymentQrDrawer } from './PaymentApprovals';
import { groupDuesByResident, type ResidentDues } from './dues';
import { receiptNo } from './receipt';
import type { OpenCharge, Payment } from './types';
import { AddChargeDrawer } from './components/AddChargeDrawer';
import { DuesTable } from './components/DuesTable';
import { GenerateDialog } from './components/GenerateDialog';
import { PaymentHistoryTable } from './components/PaymentHistoryTable';
import { PaymentReminderModal } from './components/PaymentReminderModal';
import { PaymentStatDetailDrawer, type StatDetailType } from './components/PaymentStatDetailDrawer';
import { ReceiptView } from './components/ReceiptView';
import { RecordPaymentDrawer, type RecordPaymentResidentTarget } from './components/RecordPaymentDrawer';
import { ReverseDialog } from './components/ReverseDialog';

export default function Payments() {
  const { staff, access } = useAuth();
  const { buildingId, building } = useBuilding();
  const tenantId = staff?.tenant_id || access?.owned_tenant?.tenant_id || access?.memberships?.[0]?.tenant_id || '';
  const [qrOpen, setQrOpen] = useState(false);
  const [tab, setTab] = useState<'dues' | 'history'>('dues');
  const [search, setSearch] = useState('');
  const [statDetail, setStatDetail] = useState<StatDetailType | null>(null);
  const [duesFilter, setDuesFilter] = useState<'all' | 'overdue'>('all');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'month'>('all');
  /** 'pick' = open the drawer with a resident picker. */
  const [record, setRecord] = useState<RecordPaymentResidentTarget | null | 'pick'>(null);
  const [remindTarget, setRemindTarget] = useState<ResidentDues | null>(null);
  const [gen, setGen] = useState(false);
  const [charge, setCharge] = useState(false);
  const [reverse, setReverse] = useState<Payment | null>(null);
  const [receipt, setReceipt] = useState<Payment | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const today = isoDate();

  const dues = useAsync(() => (!buildingId ? Promise.resolve([] as OpenCharge[]) : listOpenCharges(buildingId)), [buildingId]);
  const history = useAsync(() => (!buildingId ? Promise.resolve([] as Payment[]) : listPayments(buildingId)), [buildingId]);
  const qrState = useAsync(() => (tenantId ? getTenantPaymentQr(tenantId) : Promise.resolve(null)), [tenantId]);
  const reload = () => {
    dues.reload();
    history.reload();
  };

  const byResident = useMemo(() => groupDuesByResident(dues.data ?? [], today, search), [dues.data, search, today]);
  const totalDue = byResident.reduce((s, r) => s + r.total, 0);
  const totalOverdue = byResident.reduce((s, r) => s + r.overdue, 0);
  const monthStart = today.slice(0, 8) + '01';
  const confirmed = (history.data ?? []).filter((p) => p.status === 'confirmed');
  const collected = confirmed.filter((p) => p.paid_at.slice(0, 10) >= monthStart).reduce((s, p) => s + Number(p.amount), 0);
  const hist = (history.data ?? []).filter((p) => !search || p.residents.full_name.toLowerCase().includes(search.toLowerCase()));

  const displayedDues = useMemo(() => {
    if (duesFilter === 'overdue') {
      return byResident.filter((r) => r.overdue > 0);
    }
    return byResident;
  }, [byResident, duesFilter]);

  const displayedHistory = useMemo(() => {
    if (historyFilter === 'month') {
      return hist.filter((p) => p.status === 'confirmed' && p.paid_at.slice(0, 10) >= monthStart);
    }
    return hist;
  }, [hist, historyFilter, monthStart]);

  const done = (m: string) => {
    setToast(m);
    reload();
  };

  const exportCsv = () =>
    downloadCsv(`payments-${building?.name}.csv`, hist.map((p) => ({
      date: p.paid_at.slice(0, 10),
      resident: p.residents.full_name,
      amount: p.amount,
      method: p.payment_method,
      reference: p.transaction_reference ?? '',
      receipt: receiptNo(p.receipts),
      status: p.status,
    })));

  return (
    <>
      <SectionPromoBanner
        fromTop
        eyebrow="FINANCIAL HEALTH"
        title="Authoritative Collections, Transparent Cashflow."
        subtitle={
          building
            ? `${building.name} · Track rent dues, generate automated monthly charges, and record instant receipts.`
            : 'Track rent dues, generate automated monthly charges, and record instant verified receipts.'
        }
        imageSrc="/owner-assets/payments-hero.jpg"
        controls={<BuildingPicker />}
        primaryAction={{
          label: 'Record Payment',
          onClick: () => setRecord('pick'),
          icon: Wallet,
        }}
        secondaryAction={{
          label: 'Generate Rent',
          onClick: () => setGen(true),
          icon: CalendarPlus,
        }}
        extraActions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setCharge(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 sm:py-3 rounded-2xl bg-[#FFFEFC] hover:bg-[#ECE5DA] text-[#30271F] text-xs sm:text-[13.5px] font-semibold border border-[#DED6CB] transition-all cursor-pointer shadow-2xs active:scale-[0.98]"
            >
              <Plus className="size-4 text-[#343B2B]" />
              <span>Add Charge</span>
            </button>
            <button
              onClick={() => setQrOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 sm:py-3 rounded-2xl bg-[#FFFEFC] hover:bg-[#ECE5DA] text-[#30271F] text-xs sm:text-[13.5px] font-semibold border border-[#DED6CB] transition-all cursor-pointer shadow-2xs active:scale-[0.98]"
            >
              <QrCode className="size-4 text-[#343B2B]" />
              <span>{qrState.data?.payment_qr_url ? 'Update QR Scanner' : 'Upload QR Scanner'}</span>
            </button>
          </div>
        }
      />
      <div className="bg-[#FFFEFC] border border-[#ECE5DA] rounded-xl p-4 sm:p-5 mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_3px_rgba(48,39,31,0.03)]">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[#77736B]">Total Collection</span>
          <div className="flex items-baseline gap-3 mt-1">
            <span className="text-2xl sm:text-3xl font-bold text-[#30271F] tabular">{inr(collected)}</span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#EAF3E4] text-[#2F6B27] border border-[#CAD7BF]">
              ↑ {confirmed.length} Receipts
            </span>
          </div>
        </div>
        <div className="text-xs text-[#77736B] self-start sm:self-auto flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-xl bg-[#F5F0E8] border border-[#DED6CB] font-semibold text-[#30271F]">
            {new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <StatCard
          icon={<Wallet className="size-5" />}
          tone="ok"
          label="Collected this month"
          value={inr(collected)}
          onClick={() => {
            setStatDetail('collected');
            setTab('history');
            setHistoryFilter('month');
          }}
          active={tab === 'history' && historyFilter === 'month'}
          hint="Tap to view breakdown"
        />
        <StatCard
          icon={<AlertCircle className="size-5" />}
          tone="warn"
          label="Total outstanding"
          value={inr(totalDue)}
          hint={`${byResident.length} residents · Tap to view`}
          onClick={() => {
            setStatDetail('outstanding');
            setTab('dues');
            setDuesFilter('all');
          }}
          active={tab === 'dues' && duesFilter === 'all'}
        />
        <StatCard
          icon={<AlertCircle className="size-5" />}
          tone="bad"
          label="Overdue"
          value={inr(totalOverdue)}
          hint={`${byResident.filter((r) => r.overdue > 0).length} residents · Tap to view`}
          onClick={() => {
            setStatDetail('overdue');
            setTab('dues');
            setDuesFilter('overdue');
          }}
          active={tab === 'dues' && duesFilter === 'overdue'}
        />
        <StatCard
          icon={<ReceiptIcon className="size-5" />}
          tone="info"
          label="Payments recorded"
          value={confirmed.length}
          onClick={() => {
            setStatDetail('payments');
            setTab('history');
            setHistoryFilter('all');
          }}
          active={tab === 'history' && historyFilter === 'all'}
          hint="Tap to view history"
        />
      </div>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Tabs
            value={tab}
            onChange={(newTab) => {
              setTab(newTab as 'dues' | 'history');
              if (newTab === 'dues') setDuesFilter('all');
              if (newTab === 'history') setHistoryFilter('all');
            }}
            tabs={[
              { id: 'dues', label: 'Due Payments' },
              { id: 'history', label: 'Receipts & History' },
            ]}
          />
          <div className="flex gap-2 mb-4">
            <label className="relative">
              <span className="sr-only">Search</span>
              <Search className="size-4 text-muted absolute left-3 top-3" aria-hidden />
              <Input placeholder="Search resident…" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 w-56" />
            </label>
            {tab === 'history' && (
              <Button variant="secondary" disabled={!hist.length} onClick={exportCsv}>
                <Download className="size-4" />
                CSV
              </Button>
            )}
          </div>
        </div>

        {tab === 'dues' && duesFilter === 'overdue' && (
          <div className="flex items-center justify-between gap-2 mb-4 px-3.5 py-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-rose-900">
            <div className="flex items-center gap-2">
              <AlertCircle className="size-4 text-rose-600 shrink-0" />
              <span>
                Filtered by <strong>Overdue Payments only</strong> ({displayedDues.length} resident(s) with {inr(totalOverdue)} overdue)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDuesFilter('all')}
              className="text-xs font-semibold text-rose-700 hover:text-rose-900 underline cursor-pointer shrink-0"
            >
              Show all dues
            </button>
          </div>
        )}

        {tab === 'history' && historyFilter === 'month' && (
          <div className="flex items-center justify-between gap-2 mb-4 px-3.5 py-2 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <Wallet className="size-4 text-emerald-600 shrink-0" />
              <span>
                Filtered by <strong>This Month’s Collections</strong> ({displayedHistory.length} receipt(s) totaling {inr(collected)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setHistoryFilter('all')}
              className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 underline cursor-pointer shrink-0"
            >
              Show all history
            </button>
          </div>
        )}

        {tab === 'dues' ? (
          <Async state={dues}>
            {() =>
              displayedDues.length === 0 ? (
                <Empty title={duesFilter === 'overdue' ? 'No overdue payments' : 'No pending dues'}>
                  {duesFilter === 'overdue' ? 'All dues are current or paid up.' : 'Everyone is paid up.'}
                </Empty>
              ) : (
                <DuesTable
                  rows={displayedDues}
                  onCollect={(r) => setRecord({ id: r.id, full_name: r.name, phone: r.phone })}
                  onRemind={(r) => setRemindTarget(r)}
                />
              )
            }
          </Async>
        ) : (
          <Async state={history}>
            {() =>
              displayedHistory.length === 0 ? (
                <Empty title="No payments recorded" />
              ) : (
                <PaymentHistoryTable
                  rows={displayedHistory}
                  canReverse={staff?.role === 'owner'}
                  businessName={staff?.tenant_name || building?.name}
                  onReceipt={setReceipt}
                  onReverse={setReverse}
                />
              )
            }
          </Async>
        )}
      </Card>

      <PaymentStatDetailDrawer
        type={statDetail}
        onClose={() => setStatDetail(null)}
        collectedAmount={collected}
        totalDueAmount={totalDue}
        overdueAmount={totalOverdue}
        totalConfirmedCount={confirmed.length}
        duesRows={byResident}
        historyRows={history.data ?? []}
        monthName={new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
        monthStart={monthStart}
        businessName={staff?.tenant_name || building?.name}
        onCollectResident={(target) => {
          setStatDetail(null);
          setRecord(target);
        }}
        onRemindResident={(target) => {
          setStatDetail(null);
          setRemindTarget(target);
        }}
        onViewReceipt={(p) => {
          setStatDetail(null);
          setReceipt(p);
        }}
        onViewInTable={(targetTab, filter) => {
          setTab(targetTab);
          if (targetTab === 'dues' && (filter === 'all' || filter === 'overdue')) {
            setDuesFilter(filter);
          } else if (targetTab === 'history' && (filter === 'all' || filter === 'month')) {
            setHistoryFilter(filter);
          }
        }}
      />

      <RecordPaymentDrawer
        open={record !== null}
        resident={record === 'pick' ? null : record}
        onClose={() => setRecord(null)}
        onDone={(m) => {
          setRecord(null);
          done(m);
        }}
      />
      {buildingId && (
        <GenerateDialog
          open={gen}
          buildingId={buildingId}
          onClose={() => setGen(false)}
          onDone={(m) => {
            setGen(false);
            done(m);
          }}
        />
      )}
      <AddChargeDrawer
        open={charge}
        buildingId={buildingId}
        onClose={() => setCharge(false)}
        onDone={(m) => {
          setCharge(false);
          done(m);
        }}
      />
      <ReverseDialog
        payment={reverse}
        onClose={() => setReverse(null)}
        onDone={() => {
          setReverse(null);
          done('Payment reversed');
        }}
      />
      {receipt && (
        <ReceiptView p={receipt} building={building?.name ?? ''} tenant={staff?.tenant_name ?? ''} onClose={() => setReceipt(null)} />
      )}
      {remindTarget && (
        <PaymentReminderModal
          target={{
            name: remindTarget.name,
            phone: remindTarget.phone,
            totalDue: remindTarget.total,
            overdue: remindTarget.overdue,
            oldestDue: remindTarget.oldest,
          }}
          buildingName={building?.name}
          onClose={() => setRemindTarget(null)}
          onSent={(m) => setToast(m)}
        />
      )}
      {qrOpen && tenantId && (
        <PaymentQrDrawer
          tenantId={tenantId}
          initialQr={qrState.data?.payment_qr_url ?? null}
          initialUpi={qrState.data?.payment_upi_id ?? null}
          onSaved={() => {
            setQrOpen(false);
            setToast('PG Payment QR Scanner updated for residents.');
            void qrState.reload();
          }}
          onClose={() => setQrOpen(false)}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
