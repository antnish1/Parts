import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import { SearchAutocomplete } from '../../components/ui/SearchAutocomplete';
import { TablePagination } from '../../components/tables/TablePagination';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import './DelayedVorReference.css';
import { Search } from 'lucide-react';
import { PageCard } from '../../components/ui/PageCard';
import { StatusBadge } from '../../components/tables/StatusBadge';
import { getDelayedVorEligibleOrderIds } from '../../services/delayedVor.service';
import { getOrderList } from '../../services/orderList.service';

type AgeTab = 'all' | 'today' | '1-3' | '4-7' | '8-15' | '16-30' | '30+';

function matchesAgeTab(days: number, tab: AgeTab) {
  switch (tab) {
    case 'today': return days === 0;
    case '1-3': return days >= 1 && days <= 3;
    case '4-7': return days >= 4 && days <= 7;
    case '8-15': return days >= 8 && days <= 15;
    case '16-30': return days >= 16 && days <= 30;
    case '30+': return days > 30;
    default: return true;
  }
}

function elapsedDays(value: string | null | undefined) {
  if (!value) return 0;
  return Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000));
}

function formatDate(value: string | null | undefined) {
  if (!value) return '-';
  return new Date(value).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function ageLabel(days: number) {
  if (days === 0) return 'Today';
  return `${days} day${days === 1 ? '' : 's'}`;
}

export function DelayedVorPage() {
  const fullscreenPageSize = useFullscreenPageSize(15);
  const navigate = useNavigate();
  const [ageTab, setAgeTab] = useState<AgeTab>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const { data: orders = [], isLoading: ordersLoading, error: ordersError } = useQuery({ queryKey: ['delayed-vor-orders'], queryFn: getOrderList, refetchInterval: 30_000 });
  const { data: eligibleOrderIds = [], isLoading: itemsLoading, error: itemsError } = useQuery({ queryKey: ['delayed-vor-item-status-orders'], queryFn: getDelayedVorEligibleOrderIds, refetchInterval: 30_000 });

  const eligibleOrderIdSet = useMemo(() => new Set(eligibleOrderIds), [eligibleOrderIds]);
  const delayedOrders = useMemo(() => orders
    .filter((order) => String(order.order_type ?? '').trim().toUpperCase() === 'VOR')
    .filter((order) => eligibleOrderIdSet.has(String(order.id)))
    .map((order) => ({ order, days: elapsedDays(order.processed_date) })), [eligibleOrderIdSet, orders]);

  const visibleOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    return delayedOrders
      .filter(({ days }) => matchesAgeTab(days, ageTab))
      .filter(({ order }) => !term || `${order.order_no} ${order.final_order_no ?? ''} ${order.branch} ${order.customer_name ?? ''} ${order.machine_no ?? ''}`.toLowerCase().includes(term))
      .sort((a, b) => b.days - a.days);
  }, [ageTab, delayedOrders, search]);

  const isLoading = ordersLoading || itemsLoading;
  const error = ordersError || itemsError;

  const tabs: Array<{ key: AgeTab; label: string; count: number }> = [
    { key: 'all', label: 'All', count: delayedOrders.length },
    { key: 'today', label: 'Today', count: delayedOrders.filter(({ days }) => matchesAgeTab(days, 'today')).length },
    { key: '1-3', label: '1–3 Days', count: delayedOrders.filter(({ days }) => matchesAgeTab(days, '1-3')).length },
    { key: '4-7', label: '4–7 Days', count: delayedOrders.filter(({ days }) => matchesAgeTab(days, '4-7')).length },
    { key: '8-15', label: '8–15 Days', count: delayedOrders.filter(({ days }) => matchesAgeTab(days, '8-15')).length },
    { key: '16-30', label: '16–30 Days', count: delayedOrders.filter(({ days }) => matchesAgeTab(days, '16-30')).length },
    { key: '30+', label: '30+ Days', count: delayedOrders.filter(({ days }) => matchesAgeTab(days, '30+')).length },
  ];

  const totalPages = Math.max(1, Math.ceil(visibleOrders.length / fullscreenPageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = visibleOrders.slice((currentPage - 1) * fullscreenPageSize, currentPage * fullscreenPageSize);
  useEffect(() => { setPage(1); }, [search, ageTab]);
  return (
    <PageCard eyebrow="VOR Monitoring" title="Delayed VOR" description="VOR orders where at least one item row is Processed or Partially Dispatched, grouped by processing age."
      headerLeadingAction={<div className="dvor-search mb-3 flex items-center gap-2 rounded-xl border border-[#d9dee7] px-3 py-2"><Search className="h-4 w-4 text-[#facc15]" /><SearchAutocomplete className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[#eeeeee] outline-none" value={search} onValueChange={setSearch} placeholder="Search order, branch, customer or machine" suggestions={delayedOrders.flatMap(({ order }) => [order.order_no, order.final_order_no, order.branch, order.customer_name, order.machine_no].map(value => String(value ?? '')).filter(Boolean))} /></div>}

    >
      <div className="dvor-records">
      <div className="dvor-outline-tabs" role="group" aria-label="Filter delayed VOR by pending days">
        {tabs.map((tab) => (
          <button key={tab.key} type="button" className="dvor-outline-tab" aria-pressed={ageTab === tab.key} onClick={() => setAgeTab(tab.key)}>
            <span className="dvor-outline-label">{tab.label} ({tab.count})</span>
          </button>
        ))}
      </div>

      {isLoading ? <p className="text-xs text-[#a3a3a3]">Loading delayed VOR orders...</p> : null}
      {error ? <p className="rounded-xl border border-red-900 bg-[#200f0f] p-3 text-xs font-semibold text-red-300">Could not load delayed VOR orders.</p> : null}
      <div className="dvor-table flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#303030] bg-[#101010]">
        <div className="overflow-x-auto bg-[#101010]">
        <table className="w-full min-w-[960px] border-collapse text-left text-xs">
          <thead className="bg-[#092e63] text-[10px] uppercase tracking-[0.08em] text-white"><tr><th className="px-3 py-2">Pending Days</th><th className="px-3 py-2">Processed At</th><th className="px-3 py-2">Order No</th><th className="px-3 py-2">Branch</th><th className="px-3 py-2">Customer</th><th className="px-3 py-2">Machine</th><th className="px-3 py-2">Status</th></tr></thead>
          <tbody className="divide-y divide-[#303030]">
            {pageRows.map(({ order, days }) => <tr key={order.id} className="cursor-pointer bg-[#101010] text-[#e5e7eb] transition hover:bg-[#1c1c1c]" onClick={() => navigate(`/orders/${order.id}`)} title="Click to open order detail"><td className={`px-3 py-2 font-black ${days > 5 ? 'text-[#b42318]' : days >= 3 ? 'text-[#9a6700]' : 'text-[#0f4c81]'}`}>{ageLabel(days)}</td><td className="px-3 py-2 text-[#b5b5b5]">{formatDate(order.processed_date)}</td><td className="px-3 py-2 font-black text-[#0f172a]">{order.final_order_no || order.order_no}</td><td className="px-3 py-2 text-[#475569]">{order.branch}</td><td className="px-3 py-2 text-[#0f172a]">{order.customer_name || '-'}</td><td className="px-3 py-2 text-[#475569]">{order.machine_no || '-'}</td><td className="px-3 py-2"><StatusBadge status={order.status} /></td></tr>)}
          </tbody>
        </table>
        {!isLoading && !error && visibleOrders.length === 0 ? <div className="pc-table-empty-state dvor-empty-state" role="status"><img src="/Glossy%20Clipboard%20with%20Megaphone%20and%20Checkmark.png" alt="" loading="lazy" /><strong>No Delayed VOR Orders</strong><span>{search.trim() || ageTab !== "all" ? "No orders match the selected search or filter." : "There are no delayed VOR orders right now."}</span></div> : null}
        </div>
      <TablePagination page={currentPage} onPageChange={setPage} total={visibleOrders.length} />
      </div></div>
    </PageCard>
  );
}
