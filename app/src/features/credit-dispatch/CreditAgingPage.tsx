import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import { TablePagination } from '../../components/tables/TablePagination';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Copy, Search } from 'lucide-react';
import { formatMoney } from '../../services/creditDispatch.service';
import { buildPaymentReminder, getCreditCustomerAging, riskTone, type CreditCustomerAging } from '../../services/creditCustomer.service';

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-[10px] font-medium uppercase tracking-[0.13em] text-slate-400">{label}</p><p className="mt-1 text-lg font-semibold text-slate-900">{value}</p></div>;
}

function ReminderButton({ row }: { row: CreditCustomerAging }) {
  return <button type="button" onClick={() => navigator.clipboard?.writeText(buildPaymentReminder({ customer_name: row.customer_name, mobile_no: row.mobile_no, outstanding: row.outstanding, overdue: row.overdue }))} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700"><Copy className="h-4 w-4" />Copy Reminder</button>;
}

function AgingCard({ row }: { row: CreditCustomerAging }) {
  return <article className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{row.customer_name}</p><p className="mt-1 text-xs font-medium text-slate-500">{row.mobile_no} • {row.default_branch ?? '-'}</p></div><span className={`rounded-full border px-2.5 py-1 text-[10px] font-medium ${riskTone(row.risk_category)}`}>{row.risk_category}</span></div><div className="mt-4 grid grid-cols-2 gap-2"><Stat label="Outstanding" value={formatMoney(row.outstanding)} /><Stat label="Overdue" value={formatMoney(row.overdue)} /></div><div className="mt-3 grid grid-cols-4 gap-1 rounded-2xl bg-slate-50 p-2 text-center"><div><p className="text-[9px] text-slate-400">0-7</p><p className="text-[11px] font-semibold text-slate-800">{formatMoney(row.bucket_0_7)}</p></div><div><p className="text-[9px] text-slate-400">8-15</p><p className="text-[11px] font-semibold text-slate-800">{formatMoney(row.bucket_8_15)}</p></div><div><p className="text-[9px] text-slate-400">16-30</p><p className="text-[11px] font-semibold text-slate-800">{formatMoney(row.bucket_16_30)}</p></div><div><p className="text-[9px] text-slate-400">30+</p><p className="text-[11px] font-semibold text-red-700">{formatMoney(row.bucket_30_plus)}</p></div></div><div className="mt-3 grid grid-cols-2 gap-2"><Link to={'/credit-dispatch/customers/ledger?id=' + row.customer_id} className="inline-flex items-center justify-center rounded-2xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700">Ledger</Link><ReminderButton row={row} /></div></article>;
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

  return <div data-cd-theme="aging" className="cd-shell mx-auto max-w-7xl space-y-4 pb-20"><div className="cd-hero rounded-3xl border border-slate-200 bg-white p-4 shadow-sm"><Link to="/credit-dispatch/customers" className="mb-2 inline-flex items-center gap-2 text-sm font-medium text-slate-500"><ArrowLeft className="h-4 w-4" />Back</Link><p className="text-[11px] font-medium uppercase tracking-[0.15em] text-blue-600">Aging Report</p></div><div className="grid gap-3 sm:grid-cols-3"><Stat label="Outstanding" value={formatMoney(totals.outstanding)} /><Stat label="Overdue" value={formatMoney(totals.overdue)} /><Stat label="30+ Days" value={formatMoney(totals.thirty)} /></div><div className="grid gap-2 rounded-3xl border border-slate-200 bg-white p-3 shadow-sm md:grid-cols-[1fr_160px]"><label className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2"><Search className="h-4 w-4 text-slate-400" /><input className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer or mobile" /></label><select className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium" value={filter} onChange={(event) => setFilter(event.target.value)}>{['Overdue', '30+', 'All'].map((item) => <option key={item} value={item}>{item}</option>)}</select></div>{query.isLoading ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-48 animate-pulse rounded-3xl bg-slate-100" />)}</div> : filtered.length === 0 ? <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm font-medium text-slate-500">No aging records found.</div> : <><div className="grid gap-3 md:grid-cols-2 xl:hidden">{pageRows.map((row) => <AgingCard key={row.customer_id} row={row} />)}</div><div className="hidden overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm xl:block"><table className="min-w-full divide-y divide-slate-100 text-left text-xs"><thead className="bg-slate-50 text-[10px] font-medium uppercase tracking-[0.13em] text-slate-500"><tr><th className="px-4 py-3">Customer</th><th className="px-4 py-3 text-right">Outstanding</th><th className="px-4 py-3 text-right">0-7</th><th className="px-4 py-3 text-right">8-15</th><th className="px-4 py-3 text-right">16-30</th><th className="px-4 py-3 text-right">30+</th><th className="px-4 py-3">Risk</th><th className="px-4 py-3">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{pageRows.map((row) => <tr key={row.customer_id} className="hover:bg-slate-50"><td className="px-4 py-3"><p className="font-semibold text-slate-900">{row.customer_name}</p><p className="text-slate-500">{row.mobile_no} • {row.default_branch ?? '-'}</p></td><td className="px-4 py-3 text-right font-semibold text-red-700">{formatMoney(row.outstanding)}</td><td className="px-4 py-3 text-right font-medium">{formatMoney(row.bucket_0_7)}</td><td className="px-4 py-3 text-right font-medium">{formatMoney(row.bucket_8_15)}</td><td className="px-4 py-3 text-right font-medium">{formatMoney(row.bucket_16_30)}</td><td className="px-4 py-3 text-right font-semibold text-red-700">{formatMoney(row.bucket_30_plus)}</td><td className="px-4 py-3"><span className={`rounded-full border px-2 py-1 text-[10px] font-medium ${riskTone(row.risk_category)}`}>{row.risk_category}</span></td><td className="px-4 py-3"><div className="flex gap-2"><Link to={'/credit-dispatch/customers/ledger?id=' + row.customer_id} className="rounded-xl bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">Ledger</Link><ReminderButton row={row} /></div></td></tr>)}</tbody></table></div></>}<TablePagination page={currentPage} onPageChange={setPage} total={filtered.length}/></div>;
}
