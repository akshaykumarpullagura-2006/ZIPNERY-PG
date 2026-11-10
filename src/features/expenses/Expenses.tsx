/**
 * Expenses page: one ledger for bills, maintenance, salaries and purchases, plus the Vendors tab.
 * Paid/outstanding come from recorded expense payments, never from editable totals.
 */
import { useMemo, useState } from 'react';
import { Calendar, Download, Plus, Receipt, RotateCcw, Search, Wallet, X } from 'lucide-react';
import { useAsync } from '../../lib/hooks';
import { downloadCsv, fmtDate, inr, isoDate, label } from '../../lib/format';
import { useBuilding } from '../access/useBuilding';
import { Async, Badge, Button, Card, Empty, Input, Select, StatCard, Table, Tabs, Td, Toast } from '../../components/ui';
import { BuildingPicker } from '../../components/BuildingPicker';
import { listExpenseCategories } from './api';
import { useExpenses } from './useExpenses';
import { AddExpenseDrawer } from './components/AddExpenseDrawer';
import { ExpenseDetail } from './components/ExpenseDetail';
import { Vendors } from './components/Vendors';
import { SectionPromoBanner } from '../../components/SectionPromoBanner';
import type { ExpenseRow } from './types';

export default function Expenses() {
  const { buildingId, building } = useBuilding();
  const [tab, setTab] = useState<'expenses' | 'vendors'>('expenses');
  const [add, setAdd] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Filters
  const [cat, setCat] = useState('');
  const [search, setSearch] = useState('');
  const defaultMonth = isoDate().slice(0, 7);
  const [month, setMonth] = useState(defaultMonth);
  const st = useExpenses(buildingId);
  const cats = useAsync(() => listExpenseCategories(), []);

  const rows = useMemo(
    () =>
      (st.data ?? []).filter(
        (e) =>
          (!month || e.expense_date.startsWith(month)) &&
          (!cat || e.category_id === cat) &&
          (!search || `${e.title} ${e.vendors?.name ?? ''}`.toLowerCase().includes(search.toLowerCase())),
      ),
    [st.data, month, cat, search],
  );
  const sum = (k: 'total_amount' | 'paid_amount' | 'outstanding_amount') => rows.reduce((s, e) => s + Number(e[k]), 0);
  const open = (st.data ?? []).find((e) => e.id === openId) ?? null;
  const monthLabel = month
    ? new Date(month + '-01T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
    : 'All time';

  const exportCsv = () =>
    downloadCsv(`expenses-${building?.name}-${month || 'all'}.csv`, rows.map((e: ExpenseRow) => ({
      date: e.expense_date,
      title: e.title,
      category: e.expense_categories.name,
      vendor: e.vendors?.name ?? '',
      recorded_by: e.recorded_by ? `${e.recorded_by.name}${e.recorded_by.role ? ` (${e.recorded_by.role})` : ''}` : '—',
      source: e.source_type,
      amount: e.total_amount,
      status: 'paid',
    })));

  return (
    <>
      <SectionPromoBanner
        fromTop
        eyebrow="OPERATIONAL EXPENSES"
        title="Unified Ledgers, Zero Discrepancies."
        subtitle={
          building
            ? `${building.name} · Bills, maintenance, staff payroll, and vendor disbursements.`
            : 'Manage utility bills, maintenance charges, staff payroll, and vendor disbursements with automated audit tracking.'
        }
        imageSrc="/owner-assets/payments-hero.jpg"
        controls={<BuildingPicker />}
        primaryAction={{
          label: 'Add Expense',
          onClick: () => setAdd(true),
          icon: Plus,
        }}
        secondaryAction={{
          label: 'Export Ledger',
          onClick: exportCsv,
          icon: Download,
        }}
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'expenses', label: 'Expenses' },
          { id: 'vendors', label: 'Vendors' },
        ]}
      />
      {tab === 'vendors' ? (
        <Vendors />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
            <StatCard
              icon={<Receipt className="size-5" />}
              label="Total expenses paid"
              value={inr(sum('total_amount'))}
              hint={monthLabel}
            />
            <StatCard
              icon={<Wallet className="size-5" />}
              tone="ok"
              label="Expenses recorded"
              value={`${rows.length} paid`}
              hint={`${cats.data?.length ?? 0} expense categories`}
            />
          </div>

          <Card>
            {/* Integrated, Compact Filter Toolbar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 mb-3 pb-3 border-b border-[#ECE5DA]/70">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                {/* Search */}
                <div className="relative w-full sm:w-56 shrink-0">
                  <Search className="size-3.5 text-[#A8A29E] absolute left-2.5 top-2.5" aria-hidden />
                  <Input
                    placeholder="Search title or vendor…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-8 text-xs h-8.5 w-full bg-[#FAF8F5] border-[#DED6CB] focus:bg-white"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      className="absolute right-2 top-2 p-0.5 text-[#A8A29E] hover:text-[#1F1A16] cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>

                {/* Month Picker with Calendar icon */}
                <div className="flex items-center gap-1.5 h-8.5 px-2.5 rounded-lg border border-[#DED6CB] bg-[#FAF8F5] hover:bg-white transition-colors shrink-0">
                  <Calendar className="size-3.5 text-[#77736B] shrink-0" />
                  <input
                    type="month"
                    value={month}
                    onChange={(e) => setMonth(e.target.value)}
                    className="bg-transparent text-xs font-medium text-[#1F1A16] focus:outline-none cursor-pointer"
                    aria-label="Month"
                  />
                  {month && (
                    <button
                      type="button"
                      onClick={() => setMonth('')}
                      title="Clear month filter (All time)"
                      className="text-[#A8A29E] hover:text-[#1F1A16] p-0.5 cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>

                {/* Category Select */}
                <div className="shrink-0">
                  <Select
                    value={cat}
                    onChange={(e) => setCat(e.target.value)}
                    className="text-xs h-8.5 w-[145px] font-medium bg-[#FAF8F5] border-[#DED6CB] hover:bg-white transition-colors cursor-pointer"
                    aria-label="Category"
                  >
                    <option value="">All Categories</option>
                    {(cats.data ?? []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </div>

                {/* Reset Filters */}
                {(cat || search || month !== defaultMonth) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setCat('');
                      setMonth(defaultMonth);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[#77736B] hover:text-[#1F1A16] hover:bg-[#F5F0E8] transition-colors cursor-pointer shrink-0"
                  >
                    <RotateCcw className="size-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {/* Right: Record count & CSV export */}
              <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                <span className="text-[11.5px] font-semibold text-[#77736B] px-2.5 py-1 rounded-lg bg-[#FAF8F5] border border-[#ECE5DA]">
                  {rows.length} record{rows.length === 1 ? '' : 's'}
                </span>
                <Button variant="secondary" size="sm" disabled={!rows.length} onClick={exportCsv} className="h-8.5 text-xs gap-1.5 px-3">
                  <Download className="size-3.5" />
                  <span>CSV</span>
                </Button>
              </div>
            </div>

            {/* Active Filter Tags */}
            {(cat || search || !month) && (
              <div className="flex items-center gap-1.5 flex-wrap mb-3 text-xs">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#77736B] mr-1">Active:</span>
                {!month && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#ECE5DA] text-[#30271F] font-medium text-[11.5px]">
                    All time
                    <button type="button" onClick={() => setMonth(defaultMonth)} className="hover:text-red-600 cursor-pointer">
                      <X className="size-3" />
                    </button>
                  </span>
                )}
                {cat && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#ECE5DA] text-[#30271F] font-medium text-[11.5px]">
                    Category: {(cats.data ?? []).find((c) => c.id === cat)?.name || cat}
                    <button type="button" onClick={() => setCat('')} className="hover:text-red-600 cursor-pointer">
                      <X className="size-3" />
                    </button>
                  </span>
                )}
                {search && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#ECE5DA] text-[#30271F] font-medium text-[11.5px]">
                    "{search}"
                    <button type="button" onClick={() => setSearch('')} className="hover:text-red-600 cursor-pointer">
                      <X className="size-3" />
                    </button>
                  </span>
                )}
              </div>
            )}
            <Async state={st}>
              {() =>
                rows.length === 0 ? (
                  <Empty title="No expenses match" action={<Button onClick={() => setAdd(true)}>Add expense</Button>} />
                ) : (
                  <Table head={['Date', 'Expense', 'Category', 'Vendor', 'Recorded by', 'Amount', 'Status', '']}>
                    {rows.map((e) => (
                      <tr key={e.id} className="hover:bg-subtle/60">
                        <Td>{fmtDate(e.expense_date)}</Td>
                        <Td>
                          <p className="font-medium">{e.title}</p>
                          {e.source_type !== 'general' && <p className="text-[12px] text-muted">{label(e.source_type)}</p>}
                        </Td>
                        <Td>{e.expense_categories.name}</Td>
                        <Td>{e.vendors?.name ?? '—'}</Td>
                        <Td>
                          {e.recorded_by ? (
                            <div>
                              <p className="font-medium text-ink leading-tight">{e.recorded_by.name}</p>
                              {e.recorded_by.role && (
                                <span className="inline-block mt-0.5 text-[11px] px-1.5 py-0.5 text-muted bg-surface-subtle border border-line rounded">
                                  {e.recorded_by.role}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </Td>
                        <Td className="tabular font-semibold text-ink">{inr(e.total_amount)}</Td>
                        <Td><Badge status="paid">Paid</Badge></Td>
                        <Td><Button variant="ghost" size="sm" onClick={() => setOpenId(e.id)}>View</Button></Td>
                      </tr>
                    ))}
                  </Table>
                )
              }
            </Async>
          </Card>
        </>
      )}
      <AddExpenseDrawer
        open={add}
        onClose={() => setAdd(false)}
        onDone={(m) => {
          setAdd(false);
          setToast(m);
          st.reload();
        }}
      />
      {open && (
        <ExpenseDetail
          e={open}
          onClose={() => setOpenId(null)}
          onChanged={(m) => {
            setToast(m);
            st.reload();
          }}
        />
      )}
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
