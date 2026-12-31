import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle } from 'lucide-react';
import './TrackOrdersReference.css';
import { TrackDateFilter } from './TrackDateFilter';
import { PageCard } from '../../components/ui/PageCard';
import { StatusBadge } from '../../components/tables/StatusBadge';
import { OrderTypeBadge } from '../../components/tables/OrderTypeBadge';
import { getTrackOrderList } from '../../services/orderList.service';
import { getTestTrackingMeta, type TrackingMeta } from '../../services/testTrackingMeta.service';
import { getStatusRowClasses } from '../../lib/statusRowStyles';
import { useAuth } from '../../auth/useAuth';
import type { TestOrder } from '../../services/testData.service';

function CommentCountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return <span className="track-comment-count-badge inline-flex shrink-0 items-center gap-[2px] rounded-full bg-red-600 px-[3px] py-0 h-[14px] text-[9px] font-black leading-none text-white" title={`${count} comment${count === 1 ? '' : 's'}`} aria-label={`${count} comments`}><MessageCircle aria-hidden="true" className="h-[9px] w-[9px] !text-white" style={{ color: "#fff", stroke: "#fff" }} /><span className="!text-white" style={{ color: "#fff" }}>{count}</span></span>;
}

type SortKey = 'created_at' | 'order_no' | 'branch' | 'order_type' | 'status' | 'qty' | 'value' | 'comments';

function formatMoney(value: number) {
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: true });
}

function getOrderForLabel(order: { order_for?: string | null; customer_name?: string | null }) {
  return String(order.order_for ?? '').toLowerCase() === 'customer' ? order.customer_name || 'Customer' : 'Stock';
}

function toSafeNumber(value: unknown) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function getTrackingMeta(order: TestOrder, itemMeta?: TrackingMeta): TrackingMeta {
  const orderQty = toSafeNumber(order.total_qty);
  const orderValue = toSafeNumber(order.total_value);
  const orderComments = toSafeNumber(order.comment_count);
  return {
    totalQty: orderQty ?? itemMeta?.totalQty ?? 0,
    totalValue: orderValue ?? itemMeta?.totalValue ?? 0,
    commentCount: orderComments ?? itemMeta?.commentCount ?? 0,
    searchText: itemMeta?.searchText ?? '',
  };
}

export function TrackOrdersPage() {
  const pageSize = useFullscreenPageSize(15);
  const { profile, role } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [searchFocused, setSearchFocused] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<SortKey>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const { data: orders = [], isLoading } = useQuery({ queryKey: ['order-list-paged', profile?.id, role, profile?.branch], queryFn: getTrackOrderList });
  const orderIdsKey = useMemo(() => orders.map((order) => order.id).join('|'), [orders]);
  const metaQuery = useQuery({ queryKey: ['tracking-meta', profile?.id, role, profile?.branch, orderIdsKey], queryFn: () => getTestTrackingMeta(orders.map((order) => order.id)), enabled: orders.length > 0 });
  const metaMap = metaQuery.data ?? {};

  useEffect(() => { setSearch(searchParams.get('q') ?? ''); setPage(1); }, [searchParams]);

  const counts = useMemo(() => ({ total: orders.length, pending: orders.filter((order) => order.status.includes('pending')).length, approved: orders.filter((order) => order.status === 'approved').length, processed: orders.filter((order) => order.status === 'processed').length, dispatched: orders.filter((order) => order.status === 'dispatched').length, received: orders.filter((order) => order.status === 'received').length, rejected: orders.filter((order) => order.status === 'rejected').length }), [orders]);

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = orders.filter((order) => {
      const orderDate = order.created_at.slice(0, 10);
      const meta = getTrackingMeta(order, metaMap[order.id]);
      const matchesSearch = !term || `${order.order_no} ${order.final_order_no ?? ''} ${order.branch} ${getOrderForLabel(order)} ${order.customer_name ?? ''} ${order.machine_no ?? ''} ${order.order_type} ${order.status} ${order.dbms_invoice_no ?? ''} ${meta.searchText ?? ''}`.toLowerCase().includes(term);
      const matchesStatus = statusFilter === 'all' || (statusFilter === 'pending' ? order.status.includes('pending') : order.status === statusFilter);
      const matchesFrom = !dateFrom || orderDate >= dateFrom;
      const matchesTo = !dateTo || orderDate <= dateTo;
      return matchesSearch && matchesStatus && matchesFrom && matchesTo;
    });
    return [...filtered].sort((a, b) => {
      const aMeta = getTrackingMeta(a, metaMap[a.id]);
      const bMeta = getTrackingMeta(b, metaMap[b.id]);
      const av = sortKey === 'qty' ? aMeta.totalQty : sortKey === 'value' ? aMeta.totalValue : sortKey === 'comments' ? aMeta.commentCount : String(a[sortKey] ?? '').toLowerCase();
      const bv = sortKey === 'qty' ? bMeta.totalQty : sortKey === 'value' ? bMeta.totalValue : sortKey === 'comments' ? bMeta.commentCount : String(b[sortKey] ?? '').toLowerCase();
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [orders, search, statusFilter, dateFrom, dateTo, sortKey, sortDir, metaMap]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleOrders = filteredOrders.slice((safePage - 1) * pageSize, safePage * pageSize);
  function updateFilter(callback: () => void) { callback(); setPage(1); }
  function toggleSort(key: SortKey) { setPage(1); if (sortKey === key) setSortDir((current) => current === 'asc' ? 'desc' : 'asc'); else { setSortKey(key); setSortDir(key === 'created_at' ? 'desc' : 'asc'); } }
  const SortHead = ({ label, column }: { label: string; column: SortKey }) => <button type="button" className="font-black text-[#f2d15b] hover:text-white" onClick={() => toggleSort(column)}>{label}{sortKey === column ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}</button>;

  return (
    <PageCard eyebrow="" title="Track Orders" description="Order tracking workspace." headerAction={<div className="track-orders-top-controls"><input className="track-orders-inline-search" placeholder="Search order, part no, part name, branch, customer, machine, invoice, status" value={search} onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)} onChange={(event) => updateFilter(() => setSearch(event.target.value))} /><div className="track-orders-inline-date"><TrackDateFilter from={dateFrom} to={dateTo} onChange={(from,to) => updateFilter(() => { setDateFrom(from); setDateTo(to); })} /></div></div>}>
      <div className="track-reference track-orders-full-height">
      <div className="mb-2 grid grid-cols-2 gap-2 md:grid-cols-7"><button className="rounded-md border border-[#263244] bg-[#0b1020] px-2 py-1.5 text-left" onClick={() => updateFilter(() => setStatusFilter('all'))}><p className="text-[10px] uppercase text-[#6D8196]">Total</p><p className="text-sm font-black text-white">{counts.total}</p></button><button className="rounded-md border border-[#263244] bg-[#0b1020] px-2 py-1.5 text-left" onClick={() => updateFilter(() => setStatusFilter('pending'))}><p className="text-[10px] uppercase text-[#6D8196]">Pending</p><p className="text-sm font-black text-white">{counts.pending}</p></button><button className="rounded-md border border-[#263244] bg-[#0b1020] px-2 py-1.5 text-left" onClick={() => updateFilter(() => setStatusFilter('approved'))}><p className="text-[10px] uppercase text-[#6D8196]">Approved</p><p className="text-sm font-black text-white">{counts.approved}</p></button><button className="rounded-md border border-[#263244] bg-[#0b1020] px-2 py-1.5 text-left" onClick={() => updateFilter(() => setStatusFilter('processed'))}><p className="text-[10px] uppercase text-[#6D8196]">Processed</p><p className="text-sm font-black text-white">{counts.processed}</p></button><button className="rounded-md border border-[#263244] bg-[#0b1020] px-2 py-1.5 text-left" onClick={() => updateFilter(() => setStatusFilter('dispatched'))}><p className="text-[10px] uppercase text-[#6D8196]">Dispatched</p><p className="text-sm font-black text-white">{counts.dispatched}</p></button><button className="rounded-md border border-[#263244] bg-[#0b1020] px-2 py-1.5 text-left" onClick={() => updateFilter(() => setStatusFilter('received'))}><p className="text-[10px] uppercase text-[#6D8196]">Received</p><p className="text-sm font-black text-white">{counts.received}</p></button><button className="rounded-md border border-[#263244] bg-[#0b1020] px-2 py-1.5 text-left" onClick={() => updateFilter(() => setStatusFilter('rejected'))}><p className="text-[10px] uppercase text-[#6D8196]">Rejected</p><p className="text-sm font-black text-white">{counts.rejected}</p></button></div>
      
      <div className="space-y-2 md:hidden">
        {visibleOrders.map((order) => {
          const meta = getTrackingMeta(order, metaMap[order.id]);
          return (
            <button key={order.id} type="button" className="w-full rounded-2xl border border-[#d9dee7] bg-white p-3 text-left shadow-sm" onClick={() => navigate(`/orders/${order.id}`)}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="flex items-center gap-1.5 text-sm font-black text-[#0f172a]"><span className="truncate">{order.final_order_no || order.order_no}</span><CommentCountBadge count={meta.commentCount} /></p>{order.final_order_no ? <p className="text-[10px] font-semibold text-[#667085]">Temp {order.order_no}</p> : null}</div>
                <StatusBadge status={order.status} />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#667085]"><span>{order.branch}</span><span>•</span><span className="track-type-liquid" data-order-type={(order.order_type || '').trim().toUpperCase()}><OrderTypeBadge type={order.order_type} /></span><span>•</span><span>{formatDateTime(order.created_at)}</span></div>
              <p className="mt-2 truncate text-xs font-semibold text-[#0f172a]">{getOrderForLabel(order)} {order.machine_no ? `• ${order.machine_no}` : ''}</p>
              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#f8fbff] p-2 text-center text-xs"><div><p className="text-[10px] uppercase text-[#667085]">Qty</p><p className="font-black text-[#0f172a]">{meta.totalQty}</p></div><div><p className="text-[10px] uppercase text-[#667085]">Value</p><p className="font-black text-[#0f172a]">{formatMoney(meta.totalValue)}</p></div></div>
            </button>
          );
        })}
        {filteredOrders.length === 0 ? <p className="rounded-xl border border-[#d9dee7] bg-white p-3 text-xs text-[#667085]">No matching orders found.</p> : null}
      </div>
      <div className="track-orders-table-frame hidden md:flex md:flex-col"><div className="track-orders-table-viewport min-h-0 flex-1 overflow-auto"><table className="track-orders-stable-table w-full min-w-[1480px] table-fixed border-collapse text-left text-xs"><colgroup><col style={{ width: "14%" }} /><col style={{ width: "16%" }} /><col style={{ width: "12%" }} /><col style={{ width: "8%" }} /><col style={{ width: "15%" }} /><col style={{ width: "6%" }} /><col style={{ width: "10%" }} /><col style={{ width: "19%" }} /></colgroup><thead className="sticky top-0 z-10 bg-[#252219] text-[#f2d15b] shadow-[0_1px_0_#555555]"><tr className="border-b border-[#555555] text-[11px] font-bold uppercase tracking-wide"><th className="px-2.5 py-2"><SortHead label="Date & Time" column="created_at" /></th><th className="px-2.5 py-2"><SortHead label="Order No" column="order_no" /></th><th className="px-2.5 py-2"><SortHead label="Branch" column="branch" /></th><th className="px-2.5 py-2"><SortHead label="Type" column="order_type" /></th><th className="px-2.5 py-2">Customer / For</th><th className="px-2.5 py-2 text-center"><SortHead label="Qty" column="qty" /></th><th className="px-2.5 py-2 text-center"><SortHead label="Value" column="value" /></th><th className="px-2.5 py-2"><SortHead label="Status" column="status" /></th></tr></thead><tbody className="divide-y divide-[#263244] bg-[#111827]">{visibleOrders.map((order) => { const meta = getTrackingMeta(order, metaMap[order.id]); return (<tr key={order.id} className={`${getStatusRowClasses(order.status)} cursor-pointer transition hover:brightness-110`} onClick={() => navigate(`/orders/${order.id}`)} title="Click to open order detail"><td className="px-2.5 py-2 text-[#d8e3ee]">{formatDateTime(order.created_at)}</td><td className="px-2.5 py-2 font-black leading-4 text-white"><div className="flex items-center gap-1.5"><span>{order.final_order_no || order.order_no}</span><CommentCountBadge count={meta.commentCount} /></div>{order.final_order_no ? <div className="text-[10px] font-normal text-[#6D8196]">Temp {order.order_no}</div> : null}</td><td className="px-2.5 py-2 text-[#d8e3ee]">{order.branch}</td><td className="px-2.5 py-2"><span className="track-type-liquid" data-order-type={(order.order_type || '').trim().toUpperCase()}><OrderTypeBadge type={order.order_type} /></span></td><td className="px-2.5 py-2 text-[#d8e3ee]">{getOrderForLabel(order)}</td><td className="px-2.5 py-2 text-center font-black text-white">{meta.totalQty}</td><td className="px-2.5 py-2 text-center"><span className="inline-flex max-w-full items-center justify-center whitespace-nowrap rounded-full border-[1.5px] border-[#3585b2] bg-white px-2.5 py-0.5 font-normal text-[#243244]">{formatMoney(meta.totalValue)}</span></td><td className="track-orders-status-cell whitespace-nowrap px-2.5 py-2"><StatusBadge status={order.status} /></td></tr>); })}</tbody></table>{filteredOrders.length === 0 ? <p className="p-2.5 text-xs text-[#c7d2df]">No matching orders found.</p> : null}</div>
      <div data-page-pagination="true" className="track-orders-pagination pc-integrated-pagination flex items-center justify-between text-xs text-[#c7d2df]"><span>Showing {visibleOrders.length} of {filteredOrders.length}</span><div className="flex items-center gap-2"><button className="font-black text-[#82C8E5] disabled:opacity-40" disabled={safePage <= 1} onClick={() => setPage((current) => current - 1)}>Prev</button><span>{safePage} / {totalPages}</span><button className="font-black text-[#82C8E5] disabled:opacity-40" disabled={safePage >= totalPages} onClick={() => setPage((current) => current + 1)}>Next</button></div></div></div>
      <nav aria-label="Mobile Track Orders pagination" data-page-pagination="true" className="pc-integrated-pagination flex items-center justify-between text-xs md:hidden"><span>Showing {visibleOrders.length} of {filteredOrders.length}</span><div className="flex items-center gap-2"><button type="button" disabled={safePage <= 1} onClick={() => setPage((current) => current - 1)}>Prev</button><span>{safePage} / {totalPages}</span><button type="button" disabled={safePage >= totalPages} onClick={() => setPage((current) => current + 1)}>Next</button></div></nav>
      </div>
    </PageCard>
  );
}
