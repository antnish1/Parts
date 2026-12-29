import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import { TablePagination } from '../../components/tables/TablePagination';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Copy, Search } from 'lucide-react';
import './CreditAgingPage.css';
import { formatMoney } from '../../services/creditDispatch.service';
import { buildPaymentReminder, getCreditCustomerAging, riskTone, type CreditCustomerAging } from '../../services/creditCustomer.service';

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-[10px] font-medium uppercase tracking-[0.13em] text-slate-400">{label}</p><p className="mt-1 text-lg font-semibold text-slate-900">{value}</p></div>;
}

function ReminderButton({ row }: { row: CreditCustomerAging }) {
  return <button type="button" onClick={() => navigator.clipboard?.writeText(buildPaymentReminder({ customer_name: row.customer_name, mobile_no: row.mobile_no, outstanding: row.outstanding, overdue: row.overdue }))} title="Copy Reminder" aria-label={`Copy reminder for ${row.customer_name}`} className="aging-reminder-button inline-flex items-center justify-center rounded-lg p-2 text-xs font-medium"><Copy className="h-4 w-4" /></button>;
}

function AgingCard({ row }: { row: CreditCustomerAging }) {
  return <article className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{row.customer_name}</p><p className="mt-1 text-xs font-medium text-slate-500">{row.mobile_no} • {row.default_branch ?? '-'}</p></div><span className={`aging-risk-gloss ${riskTone(row.risk_category)}`}>{row.risk_category}</span></div><div className="mt-4 grid grid-cols-2 gap-2"><Stat label="Outstanding" value={formatMoney(row.outstanding)} /><Stat label="Overdue" value={formatMoney(row.overdue)} /></div><div className="mt-3 grid grid-cols-4 gap-1 rounded-2xl bg-slate-50 p-2 text-center"><div><p className="text-[9px] text-slate-400">0-7</p><p className="text-[11px] font-semibold text-slate-800">{formatMoney(row.bucket_0_7)}</p></div><div><p className="text-[9px] text-slate-400">8-15</p><p className="text-[11px] font-semibold text-slate-800">{formatMoney(row.bucket_8_15)}</p></div><div><p className="text-[9px] text-slate-400">16-30</p><p className="text-[11px] font-semibold text-slate-800">{formatMoney(row.bucket_16_30)}</p></div><div><p className="text-[9px] text-slate-400">30+</p><p className="text-[11px] font-semibold text-red-700">{formatMoney(row.bucket_30_plus)}</p></div></div><div className="mt-3 grid grid-cols-2 gap-2"><Link to={'/credit-dispatch/customers/ledger?id=' + row.customer_id} className="aging-ledger-button aging-ledger-gloss inline-flex items-center justify-center"><span className="aging-ledger-label" style={{ color: "#fff", WebkitTextFillColor: "#fff" }}>Ledger</span></Link><ReminderButton row={row} /></div></article>;
}

export function CreditAgingPage() {
  const fullscreenPageSize = useFullscreenPageSize(15);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('Overdue');
  const query = useQuery({ queryKey: ['credit-aging'], queryFn: getCreditCustomerAging, refetchInterval: 30000 });
  const rows = query.data ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === 'Overdue' && Number(row.overdue || 0) <= 0) return false;
      if (filter === '30+' && Number(row.bucket_30_plus || 0) <= 0) return false;
      if (!q) return true;
      return [row.customer_name, row.mobile_no, row.default_branch, row.customer_type, row.risk_category].some((value) => String(value ?? '').toLowerCase().includes(q));
    });
  }, [rows, search, filter]);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / fullscreenPageSize)));
  const pageRows = filtered.slice((currentPage - 1) * fullscreenPageSize, currentPage * fullscreenPageSize);
  useEffect(() => { setPage(1); }, [search, filter]);
  const totals = filtered.reduce((acc, row) => ({ outstanding: acc.outstanding + Number(row.outstanding || 0), overdue: acc.overdue + Number(row.overdue || 0), thirty: acc.thirty + Number(row.bucket_30_plus || 0) }), { outstanding: 0, overdue: 0, thirty: 0 });

  return <div data-cd-theme="aging" className="cd-shell aging-report-page mx-auto max-w-none pb-20">
    <div className="cd-hero aging-report-header">
      <h1 className="aging-report-title">AGING REPORT</h1>
      <label className="aging-report-search"><Search className="h-4 w-4" /><input aria-label="Search customer or mobile" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer or mobile" /></label>
      <div className="aging-report-header-actions">
        <select aria-label="Aging filter" className="aging-report-filter" value={filter} onChange={(event) => setFilter(event.target.value)}>{['Overdue', '30+', 'All'].map((item) => <option key={item} value={item}>{item}</option>)}</select>
        <Link to="/credit-dispatch/customers" className="aging-report-back">Back</Link>
      </div>
    </div>
    <div className="aging-summary-strip" aria-label="Aging report totals">
      <div className="aging-summary-item"><span>Outstanding: </span><strong>{formatMoney(totals.outstanding)}</strong></div>
      <div className="aging-summary-item"><span>Overdue: </span><strong>{formatMoney(totals.overdue)}</strong></div>
      <div className="aging-summary-item"><span>30+ Days: </span><strong>{formatMoney(totals.thirty)}</strong></div>
    </div>
    {query.isLoading ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-48 animate-pulse rounded-3xl bg-slate-100" />)}</div> : filtered.length === 0 ? <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm font-medium text-slate-500">No aging records found.</div> : <><div className="grid gap-3 md:grid-cols-2 xl:hidden">{pageRows.map((row) => <AgingCard key={row.customer_id} row={row} />)}</div><div className="aging-report-table-scroll hidden overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm xl:block"><table className="aging-report-table min-w-full divide-y divide-slate-100 text-left text-xs"><thead className="bg-slate-50 text-[10px] font-medium uppercase tracking-[0.13em] text-slate-500"><tr><th className="px-3 py-3">Customer Name</th><th className="px-3 py-3">Mobile Number</th><th className="px-3 py-3">Branch</th><th className="px-4 py-3 text-right">Outstanding</th><th className="px-4 py-3 text-right">0-7</th><th className="px-4 py-3 text-right">8-15</th><th className="px-4 py-3 text-right">16-30</th><th className="px-4 py-3 text-right">30+</th><th className="px-3 py-3 text-center">Risk</th><th className="px-3 py-3 text-center">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{pageRows.map((row) => <tr key={row.customer_id} className="hover:bg-slate-50"><td className="px-3 py-3 font-semibold text-slate-900">{row.customer_name}</td><td className="px-3 py-3 whitespace-nowrap">{row.mobile_no || '-'}</td><td className="px-3 py-3 whitespace-nowrap">{row.default_branch ?? '-'}</td><td className="px-4 py-3 text-right"><span className="aging-outstanding-pill">{formatMoney(row.outstanding)}</span></td><td className="px-4 py-3 text-right font-medium">{formatMoney(row.bucket_0_7)}</td><td className="px-4 py-3 text-right font-medium">{formatMoney(row.bucket_8_15)}</td><td className="px-4 py-3 text-right font-medium">{formatMoney(row.bucket_16_30)}</td><td className="px-4 py-3 text-right font-semibold text-red-700">{formatMoney(row.bucket_30_plus)}</td><td className="px-3 py-3 text-center"><span className={`aging-risk-gloss ${riskTone(row.risk_category)}`}>{row.risk_category}</span></td><td className="px-3 py-3"><div className="flex items-center justify-center gap-2 whitespace-nowrap"><Link to={'/credit-dispatch/customers/ledger?id=' + row.customer_id} className="aging-ledger-button aging-ledger-gloss"><span className="aging-ledger-label" style={{ color: "#fff", WebkitTextFillColor: "#fff" }}>Ledger</span></Link><ReminderButton row={row} /></div></td></tr>)}</tbody></table></div></>}<TablePagination page={currentPage} onPageChange={setPage} total={filtered.length}/></div>;
}
