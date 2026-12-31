import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import './CreditCustomersPage.css';
import { SearchAutocomplete } from '../../components/ui/SearchAutocomplete';
import * as XLSX from 'xlsx';
import { TablePagination } from '../../components/tables/TablePagination';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Clock3, Download, UserRound, UsersRound } from 'lucide-react';
import { formatMoney } from '../../services/creditDispatch.service';
import { getCreditCustomerOutstanding, getCreditCustomerOffices, type CreditCustomerOutstanding } from '../../services/creditCustomer.service';

function SmallStat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return <div className="min-w-0 border-r border-slate-200 px-3 py-2 last:border-r-0"><p className="truncate text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p><p className={`customer-ledger-kpi-value customer-ledger-kpi-${tone}`} title={value}>{value}</p></div>;
}

function CustomerCard({ row }: { row: CreditCustomerOutstanding }) {
  const navigate = useNavigate();
  const ledgerUrl = '/credit-dispatch/customers/ledger?id=' + row.customer_id;
  return (
    <article role="link" tabIndex={0} aria-label={`Open ledger for ${row.customer_name}`} onClick={() => navigate(ledgerUrl)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); navigate(ledgerUrl); } }} className="credit-customer-clickable-row cursor-pointer border-b border-slate-200 bg-white px-3 py-2">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{row.customer_name}</p><p className="mt-1 text-xs font-medium text-slate-500">{row.mobile_no} • {row.office ?? row.default_branch ?? '-'}</p></div>
        <span data-risk={String(row.risk_category).toLowerCase()} className="credit-customer-risk-pill">{row.risk_category}</span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 border-y border-slate-100 py-2 text-center">
        <div><p className="text-[10px] font-medium uppercase text-slate-400">Credit</p><p className="text-xs font-semibold text-slate-900">{formatMoney(row.total_credit)}</p></div>
        <div><p className="text-[10px] font-medium uppercase text-slate-400">Paid</p><p className="text-xs font-semibold text-emerald-700">{formatMoney(row.total_received)}</p></div>
        <div><p className="text-[10px] font-medium uppercase text-slate-400">Due</p><p className="text-xs font-semibold text-red-700">{formatMoney(row.outstanding)}</p></div>
      </div>
      <p className="mt-2 text-xs text-slate-600">Credits {row.total_dispatches ?? 0} · Open {row.open_dispatches ?? 0} · Pending approval {formatMoney(row.pending_approval_amount)}</p>{row.overdue > 0 ? <p className="mt-1 text-xs font-medium text-red-700">Overdue {formatMoney(row.overdue)}</p> : null}
      <div className="mt-2 flex items-center justify-end gap-2"><Link to={'/credit-dispatch/customers/profile?id=' + row.customer_id} aria-label="Customer profile" title="Customer profile" onClick={(event) => event.stopPropagation()} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"><UserRound className="h-4 w-4" /></Link></div>
    </article>
  );
}

export function CreditCustomersPage() {
  const navigate = useNavigate();
  const fullscreenPageSize = useFullscreenPageSize(15);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [office,setOffice]=useState('All');
  const officeQuery=useQuery({queryKey:['credit-customer-offices'],queryFn:getCreditCustomerOffices});
  const [filter, setFilter] = useState('All');
  const query = useQuery({ queryKey: ['credit-customers',office], queryFn: () => getCreditCustomerOutstanding(office), refetchInterval: 30000 });
  const rows = query.data ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === 'Pending Approval' && Number(row.pending_approval_amount || 0) <= 0) return false;
      if (filter === 'Rejected' && Number(row.rejected_amount || 0) <= 0) return false;
      if (filter === 'Overdue' && Number(row.overdue || 0) <= 0) return false;
      if (filter === 'Outstanding' && Number(row.outstanding || 0) <= 0) return false;
      if (!q) return true;
      return [row.customer_name, row.mobile_no, row.default_branch, row.customer_type, row.risk_category, row.business_partner_code, row.gst_no].some((value) => String(value ?? '').toLowerCase().includes(q));
    });
  }, [rows, search, filter]);

  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / fullscreenPageSize)));
  const pageRows = filtered.slice((currentPage - 1) * fullscreenPageSize, currentPage * fullscreenPageSize);
  useEffect(() => { setPage(1); }, [search, office, filter]);
  const totalOutstanding = filtered.reduce((sum, row) => sum + Number(row.outstanding || 0), 0);
  const totalOverdue = filtered.reduce((sum, row) => sum + Number(row.overdue || 0), 0);

  const exportCustomers = () => { const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(filtered.map(row=>({Customer:row.customer_name,Mobile:row.mobile_no,Office:row.office??row.default_branch,Credits:row.total_dispatches,Open:row.open_dispatches,Issued:row.total_credit,Received:row.total_received,Outstanding:row.outstanding,PendingApproval:row.pending_approval_amount,Correction:row.correction_amount,Rejected:row.rejected_amount,Overdue:row.overdue}))), 'Customers'); XLSX.writeFile(book, 'customer-credit-register.xlsx'); };
  return (
    <div data-cd-theme="customers" className="cd-shell customer-ledger-list w-full min-w-0 space-y-2 px-1 pb-2">
      <div className="customer-ledger-textured-panel"><header className="customer-ledger-textured-header flex min-h-12 items-center justify-between gap-3 px-3 py-2 text-slate-900">
        <div className="flex min-w-0 items-center gap-2"><UsersRound className="customer-ledger-heading-icon h-4 w-4 shrink-0 text-teal-700" /><h1 className="truncate text-base font-semibold">Customer Ledger</h1></div>
        <nav className="flex items-center gap-1" aria-label="Ledger actions">
          <Link to="/credit-dispatch/customers/aging" title="Aging report" aria-label="Aging report" className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-slate-100/80"><Clock3 className="h-4 w-4" /></Link>
          <button type="button" onClick={exportCustomers} title="Export Excel" aria-label="Export Excel" className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-slate-100/80"><Download className="h-4 w-4" /></button>
          <Link to="/credit-dispatch" title="Back to Credit Dispatch" className="credit-customer-back-button">Back</Link>
        </nav>
      </header>
      <div className="customer-ledger-textured-kpis grid grid-cols-3 gap-1.5 lg:grid-cols-6"><SmallStat tone="blue" label="Customers" value={String(filtered.length)} /><SmallStat tone="blue" label="Outstanding" value={formatMoney(totalOutstanding)} /><SmallStat tone="red" label="Overdue" value={formatMoney(totalOverdue)} /><SmallStat tone="purple" label="Issued" value={formatMoney(filtered.reduce((n,r)=>n+Number(r.total_credit),0))} /><SmallStat tone="green" label="Received" value={formatMoney(filtered.reduce((n,r)=>n+Number(r.total_received),0))} /><SmallStat tone="amber" label="Pending Approval (included)" value={formatMoney(filtered.reduce((n,r)=>n+Number(r.pending_approval_amount??0),0))} /></div></div>
      <div className="grid gap-2 border-b border-slate-200 bg-white px-2 py-2 md:grid-cols-[minmax(0,1fr)_180px_180px]"><label className="customer-ledger-search flex h-9 items-center gap-2 rounded-md border border-amber-400 bg-white px-2"><Search className="h-4 w-4 text-slate-500" /><SearchAutocomplete className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none" value={search} onValueChange={setSearch} placeholder="Search customer, mobile, BP code or GST" suggestions={rows.flatMap(row => [row.customer_name, row.mobile_no, row.business_partner_code, row.gst_no].map(value => String(value ?? '')).filter(Boolean))} /></label><select aria-label="Office" className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs" value={office} onChange={e=>setOffice(e.target.value)}>{['All',...(officeQuery.data??[])].map(x=><option key={x} value={x}>{x==='All'?'All Offices':x}</option>)}</select><select className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium" value={filter} onChange={(event) => setFilter(event.target.value)}>{['Outstanding', 'Overdue', 'Pending Approval', 'Rejected', 'All'].map((item) => <option key={item} value={item}>{item}</option>)}</select></div>
      {query.isLoading ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-48 animate-pulse rounded-3xl bg-slate-100" />)}</div> : filtered.length === 0 ? <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm font-medium text-slate-500">No customer ledger found.</div> : <><div className="overflow-hidden border-y border-slate-200 bg-white xl:hidden">{pageRows.map((row) => <CustomerCard key={row.customer_id} row={row} />)}</div><div className="hidden w-full overflow-x-auto border-y border-slate-200 bg-white xl:block"><table className="w-full min-w-[1080px] divide-y divide-slate-100 text-left text-xs"><thead className="bg-[#eaf0f6] text-[10px] font-semibold uppercase tracking-wide text-[#34516d]"><tr><th className="px-2 py-2">Customer</th><th className="px-2 py-2">Office</th><th className="px-2 py-2">Credits / Open</th><th className="px-2 py-2">Pending Approval</th><th className="px-2 py-2 text-right">Credit</th><th className="px-2 py-2 text-right">Received</th><th className="px-2 py-2 text-right">Outstanding</th><th className="px-2 py-2 text-right">Overdue</th><th className="px-2 py-2">Risk</th><th className="px-2 py-2">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{pageRows.map((row) => <tr key={row.customer_id} role="link" tabIndex={0} aria-label={`Open ledger for ${row.customer_name}`} onClick={() => navigate('/credit-dispatch/customers/ledger?id=' + row.customer_id)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); navigate('/credit-dispatch/customers/ledger?id=' + row.customer_id); } }} className="credit-customer-clickable-row cursor-pointer hover:bg-[#f1f6fb] transition-colors"><td className="px-2 py-2"><Link onClick={(event) => event.stopPropagation()} className="font-semibold text-blue-700" to={'/credit-dispatch/customers/ledger?id='+row.customer_id}>{row.customer_name}</Link><p className="text-slate-500">{row.mobile_no} • {row.customer_type}</p></td><td className="px-2 py-2 font-medium text-slate-600">{row.office ?? row.default_branch ?? '-'}</td><td className="px-2 py-2">{row.total_dispatches ?? 0} / {row.open_dispatches ?? 0}</td><td className="px-2 py-2 text-amber-700"><span className="customer-ledger-money-pill customer-ledger-money-pending">{formatMoney(row.pending_approval_amount)}</span></td><td className="px-2 py-2 text-right font-medium"><span className="customer-ledger-money-pill customer-ledger-money-credit">{formatMoney(row.total_credit)}</span></td><td className="px-2 py-2 text-right font-medium text-emerald-700"><span className="customer-ledger-money-pill customer-ledger-money-received">{formatMoney(row.total_received)}</span></td><td className="px-2 py-2 text-right font-semibold text-red-700"><span className="customer-ledger-money-pill customer-ledger-money-outstanding">{formatMoney(row.outstanding)}</span></td><td className="px-2 py-2 text-right font-medium text-red-600"><span className="customer-ledger-money-pill customer-ledger-money-overdue">{formatMoney(row.overdue)}</span></td><td className="px-2 py-2"><span data-risk={String(row.risk_category).toLowerCase()} className="credit-customer-risk-pill">{row.risk_category}</span></td><td className="px-2 py-2"><div className="flex items-center gap-1"><Link to={'/credit-dispatch/customers/profile?id=' + row.customer_id} aria-label="Customer profile" title="Customer profile" className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"><UserRound className="h-4 w-4" /></Link></div></td></tr>)}</tbody></table></div></>}
      <div className="customer-ledger-pagination mt-auto"><TablePagination page={currentPage} onPageChange={setPage} total={filtered.length} /></div>
    </div>
  );
}
