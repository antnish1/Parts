import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, BarChart3, Building2, ChevronDown, Download, FileSpreadsheet, FileText, Filter, Layers3, Package, RotateCcw } from 'lucide-react';
import { PageCard } from '../../components/ui/PageCard';
import { PageSkeleton } from '../../components/ui/PageSkeleton';
import { getOrderList } from '../../services/orderList.service';
import { downloadOrdersCsv, downloadOrdersExcel, summarizeByBranch, summarizeByStatus } from '../../services/testReport.service';

const readable = (value: string) => value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
const compactNumber = (value: number) => value.toLocaleString('en-IN');
const palette = ['#2563eb', '#0d9488', '#7c3aed', '#d97706', '#0891b2'];
type SummaryRow = { label: string; count: number };

function SummaryPanel({ title, subtitle, rows, total, active, onSelect, accent }: {
  title: string; subtitle: string; rows: SummaryRow[]; total: number;
  active: string; onSelect: (value: string) => void; accent: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const sorted = useMemo(() => [...rows].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)), [rows]);
  const visible = expanded ? sorted : sorted.slice(0, 5);
  const max = Math.max(1, ...sorted.map((row) => row.count));
  return <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
    <div className="mb-3 flex items-start justify-between gap-2">
      <div><h2 className="text-[13px] font-bold text-slate-800">{title}</h2><p className="text-[10px] text-slate-500">{subtitle}</p></div>
      <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{sorted.length} total</span>
    </div>
    <div className="space-y-2.5">
      {visible.map((row, index) => <button key={row.label} type="button" aria-pressed={active === row.label} onClick={() => onSelect(active === row.label ? 'all' : row.label)} className={`block w-full rounded-lg border px-2 py-1.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/50 ${active === row.label ? 'border-blue-400 bg-blue-50' : 'border-transparent'}`}>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-[11px] font-medium text-slate-700" title={row.label}>{readable(row.label)}</span>
          <span className="shrink-0 text-[11px] font-bold tabular-nums text-slate-800">{compactNumber(row.count)} <span className="font-normal text-slate-400">({total ? Math.round(row.count / total * 100) : 0}%)</span></span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full transition-all duration-300" style={{ width: `${row.count / max * 100}%`, background: active === row.label ? '#1d4ed8' : palette[index % palette.length] ?? accent }} /></div>
      </button>)}
      {!sorted.length && <p className="rounded-lg bg-slate-50 px-3 py-7 text-center text-xs text-slate-500">No matching data</p>}
    </div>
    {sorted.length > 5 && <button type="button" onClick={() => setExpanded(!expanded)} className="mt-3 flex w-full items-center justify-center gap-1 border-t border-slate-100 pt-2 text-[11px] font-semibold text-blue-700 hover:text-blue-900">{expanded ? 'Show less' : `Show all ${sorted.length}`}<ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} /></button>}
  </section>;
}

export function ReportsPage() {
  const [branchFilter, setBranchFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [exportOpen, setExportOpen] = useState(false);
  const { data: orders = [], isLoading, isError } = useQuery({ queryKey: ['order-list-paged'], queryFn: getOrderList });
  const branches = useMemo(() => [...new Set(orders.map((order) => order.branch))].sort(), [orders]);
  const statuses = useMemo(() => [...new Set(orders.map((order) => order.status))].sort(), [orders]);
  const filteredOrders = useMemo(() => orders.filter((order) => (branchFilter === 'all' || order.branch === branchFilter) && (statusFilter === 'all' || order.status === statusFilter)), [orders, branchFilter, statusFilter]);
  const branchRows = useMemo(() => summarizeByBranch(filteredOrders), [filteredOrders]);
  const statusRows = useMemo(() => summarizeByStatus(filteredOrders), [filteredOrders]);
  const activeFilters = branchFilter !== 'all' || statusFilter !== 'all';
  const kpis = [
    { label: 'Total orders', value: orders.length, Icon: Package, color: '#173c70', background: '#eff6ff' },
    { label: 'Filtered orders', value: filteredOrders.length, Icon: Filter, color: '#b45309', background: '#fffbeb' },
    { label: 'Branches', value: branchRows.length, Icon: Building2, color: '#0f766e', background: '#f0fdfa' },
    { label: 'Statuses', value: statusRows.length, Icon: Layers3, color: '#6d28d9', background: '#f5f3ff' },
  ];
  return <PageCard eyebrow="Analytics" title="Reports" description="Filtered operational reports.">
    <div className="space-y-3 text-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><div className="rounded-lg bg-[#eaf2ff] p-2 text-[#173c70]"><BarChart3 className="h-4 w-4" /></div><div><h2 className="text-sm font-bold">Reports overview</h2><p className="text-[10px] text-slate-500">Orders, branches and status insights</p></div></div>
        <div className="flex items-center gap-2">
          {activeFilters && <button type="button" onClick={() => { setBranchFilter('all'); setStatusFilter('all'); }} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"><RotateCcw className="h-3.5 w-3.5" /> Reset</button>}
          <div className="relative">
            <button type="button" aria-expanded={exportOpen} onClick={() => setExportOpen(!exportOpen)} disabled={!filteredOrders.length} className="inline-flex items-center gap-1.5 rounded-lg bg-[#173c70] px-3 py-2 text-[11px] font-semibold text-white hover:bg-[#24558e] disabled:opacity-40"><Download className="h-3.5 w-3.5" /> Export <ChevronDown className="h-3 w-3" /></button>
            {exportOpen && <div className="absolute right-0 top-full z-20 mt-1 w-36 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
              <button type="button" onClick={() => { downloadOrdersCsv(filteredOrders); setExportOpen(false); }} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-slate-50"><FileText className="h-4 w-4 text-slate-500" /> CSV</button>
              <button type="button" onClick={() => { downloadOrdersExcel(filteredOrders, 'filtered-orders'); setExportOpen(false); }} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-slate-50"><FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Excel</button>
            </div>}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{kpis.map(({ label, value, Icon, color, background }) => <div key={label} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm"><span className="shrink-0 rounded-lg p-2" style={{ background, color }}><Icon className="h-4 w-4" /></span><p className="min-w-0 flex-1 text-[10px] font-medium text-slate-500">{label}</p><p className="shrink-0 text-right text-xl font-bold tabular-nums text-slate-800">{compactNumber(value)}</p></div>)}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"><Building2 className="h-4 w-4 shrink-0 text-slate-400" /><span className="sr-only">Branch</span><select aria-label="Filter by branch" value={branchFilter} onChange={(event) => setBranchFilter(event.target.value)} className="min-w-0 w-full bg-transparent py-1 text-xs font-medium text-slate-700 outline-none"><option value="all">All branches</option>{branches.map((branch) => <option key={branch} value={branch}>{readable(branch)}</option>)}</select></label>
        <label className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"><Activity className="h-4 w-4 shrink-0 text-slate-400" /><span className="sr-only">Status</span><select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="min-w-0 w-full bg-transparent py-1 text-xs font-medium text-slate-700 outline-none"><option value="all">All statuses</option>{statuses.map((status) => <option key={status} value={status}>{readable(status)}</option>)}</select></label>
      </div>
      {isLoading ? <PageSkeleton variant="dashboard" /> : isError ? <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">Unable to load reports. Please retry.</p> : <div className="grid items-start gap-3 lg:grid-cols-2">
        <SummaryPanel title="Branch performance" subtitle="Orders by branch · select to filter" rows={branchRows} total={filteredOrders.length} active={branchFilter} onSelect={setBranchFilter} accent="#2563eb" />
        <SummaryPanel title="Order status" subtitle="Current order stages · select to filter" rows={statusRows} total={filteredOrders.length} active={statusFilter} onSelect={setStatusFilter} accent="#0d9488" />
      </div>}
    </div>
  </PageCard>;
}
