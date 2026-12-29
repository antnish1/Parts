import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import './ApprovalQueueReference.css';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { PageCard } from '../../components/ui/PageCard';
import { StatusBadge } from '../../components/tables/StatusBadge';
import { OrderTypeBadge } from '../../components/tables/OrderTypeBadge';
import { ApprovalOverrideConfirm } from '../../components/ui/ApprovalOverrideConfirm';
import { BlockingActionOverlay } from '../../components/ui/FeedbackModal';
import { useAuth } from '../../auth/useAuth';
import { getApprovalOrderList } from '../../services/orderList.service';
import {
  acceptTestOrderReviewEdits,
  approveTestOrderWithOriginalQty,
  setTestOrderApproved,
  setTestOrderManagerApproved,
  setTestOrderManagerRejected,
  setTestOrderRejected,
  updateTestOrderItemQty,
} from '../../services/testApproval.service';
import { getTestOrderView } from '../../services/testOrderView.service';
import { getEffectiveQty, getEffectiveValue } from '../../lib/orderLogic';

function normalizeWorkflow(value: string) {
  return value.toLowerCase().replace(/[^a-z]/g, '');
}

function isManagerApprovalStage(order: { status?: string | null; approval_status?: string | null }) {
  return normalizeWorkflow(`${order.status ?? ''} ${order.approval_status ?? ''}`).includes('pendingmanagerapproval');
}

function isPendingWorkflow(order: { status?: string | null; approval_status?: string | null }) {
  return normalizeWorkflow(`${order.status ?? ''} ${order.approval_status ?? ''}`).includes('pending');
}

function formatMoney(value: number) {
  return `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getOrderForLabel(order: { order_for?: string | null; customer_name?: string | null }) {
  return String(order.order_for ?? '').toLowerCase() === 'customer' ? order.customer_name || 'Customer' : 'Stock';
}

function toSafeNumber(value: unknown) {
  if (value === null || value === undefined || value === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function getOrderTotalQty(order: { total_qty?: number | string | null }) {
  return toSafeNumber(order.total_qty);
}

function getOrderTotalValue(order: { total_value?: number | string | null }) {
  return toSafeNumber(order.total_value);
}

export function ApprovalsPage() {
  const fullscreenPageSize = useFullscreenPageSize(10);
  const navigate = useNavigate();
  const { role, profile } = useAuth();
  const { reviewOrderId = '' } = useParams();
  const isReviewPage = !!reviewOrderId;
  const [orderGroup, setOrderGroup] = useState<'customer' | 'stock'>('customer');
  const [warrantyFilter, setWarrantyFilter] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [minValue, setMinValue] = useState('');
  const [maxValue, setMaxValue] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState('');
  const [editedQty, setEditedQty] = useState<Record<string, string>>({});
  const [openActionMenuId, setOpenActionMenuId] = useState('');

  const { data: orders = [], refetch, isLoading } = useQuery({
    queryKey: ['approval-order-list'],
    queryFn: getApprovalOrderList,
  });

  type OrderRow = (typeof orders)[number];

  const [pendingOverride, setPendingOverride] = useState<{ order: OrderRow; action: 'managerApprove' } | null>(null);

  const reviewQuery = useQuery({
    queryKey: ['approval-review', reviewOrderId],
    queryFn: () => getTestOrderView(reviewOrderId),
    enabled: isReviewPage,
  });

  const pendingOrders = useMemo(
    () =>
      orders.filter((order) => {
        if (!isPendingWorkflow(order)) return false;
        if (role === 'super') return order.approver_id === profile?.id && order.status === 'pending_approval';
        if (role === 'manager' || role === 'director') return true;
        return role === 'developer';
      }),
    [orders, profile?.id, role],
  );

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return pendingOrders;

    return pendingOrders.filter((order) => {
      const totalQty = getOrderTotalQty(order);
      const totalValue = getOrderTotalValue(order);
      return `${order.order_no} ${order.final_order_no ?? ''} ${order.branch} ${order.order_type} ${getOrderForLabel(order)} ${order.customer_name ?? ''} ${order.machine_no ?? ''} ${order.approver?.full_name ?? ''} ${totalQty} ${totalValue}`
        .toLowerCase()
        .includes(term);
    });
  }, [pendingOrders, search]);

  const groupOf = (order: OrderRow) => String(order.order_for ?? '').trim().toLowerCase() === 'customer' ? 'customer' : 'stock';
  const warrantyOf = (order: OrderRow) => String(order.warranty_status ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  const visibleOrders = useMemo(() => filteredOrders.filter(order => groupOf(order) === orderGroup && (orderGroup !== 'customer' || !warrantyFilter || warrantyOf(order) === warrantyFilter) && (!typeFilter || order.order_type === typeFilter) && (!branchFilter || order.branch === branchFilter) && (!minValue || getOrderTotalValue(order) >= Number(minValue)) && (!maxValue || getOrderTotalValue(order) <= Number(maxValue))), [filteredOrders,typeFilter,branchFilter,minValue,maxValue,orderGroup,warrantyFilter]);
  const totalPages = Math.max(1, Math.ceil(visibleOrders.length / fullscreenPageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = visibleOrders.slice((currentPage - 1) * fullscreenPageSize, currentPage * fullscreenPageSize);
  useEffect(() => { setPage(1); }, [search, reviewOrderId, typeFilter, branchFilter, minValue, maxValue, orderGroup, warrantyFilter]);
  const isBlockingAction = !!busyId;
  const blockingLabel = busyId.includes('reject')
    ? 'Rejecting order'
    : busyId.includes('approve') || busyId.includes('Approve')
      ? 'Approving order'
      : busyId.includes('acceptEdits')
        ? 'Accepting edits and approving'
        : busyId.includes('approveOriginal')
          ? 'Approving original qty'
          : 'Saving changes';

  function needsManagerOverride(order: OrderRow, action: 'approve' | 'reject' | 'managerApprove' | 'managerReject') {
    if ((role !== 'manager' && role !== 'director')) return false;
    if (isManagerApprovalStage(order)) return false;
    if (action !== 'managerApprove') return false;
    if (['manager', 'director'].includes(order.approver?.role ?? '') || order.approver_id === profile?.id) return false;
    return true;
  }

  async function runAction(order: OrderRow, action: 'approve' | 'reject' | 'managerApprove' | 'managerReject', confirmedOverride = false) {
    setMessage('');
    setOpenActionMenuId('');

    if (!confirmedOverride && needsManagerOverride(order, action)) {
      setPendingOverride({ order, action: 'managerApprove' });
      return;
    }

    setBusyId(`${order.id}-${action}`);
    try {
      if (action === 'approve') {
        if ((role === 'manager' || role === 'director')) await setTestOrderManagerApproved(order);
        else await setTestOrderApproved(order);
      }
      if (action === 'reject') {
        if ((role === 'manager' || role === 'director')) await setTestOrderManagerRejected(order);
        else await setTestOrderRejected(order);
      }
      if (action === 'managerApprove') await setTestOrderManagerApproved(order);
      if (action === 'managerReject') await setTestOrderManagerRejected(order);

      const labels = {
        approve: (role === 'manager' || role === 'director') ? 'approved by manager' : 'sent to manager approval',
        reject: 'rejected',
        managerApprove: 'manager approved',
        managerReject: 'manager rejected',
      };
      setMessage(`${order.order_no} ${labels[action]}.`);
      setPendingOverride(null);
      await refetch();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Approval action failed.');
    } finally {
      setBusyId('');
    }
  }

  async function runReviewOrderAction(action: 'acceptEdits' | 'approveOriginal') {
    if (!reviewQuery.data) return;
    const order = reviewQuery.data.order as unknown as OrderRow;
    setMessage('');
    setBusyId(`${order.id}-${action}`);

    try {
      if (action === 'acceptEdits') {
        for (const item of reviewQuery.data.items) {
          const qty = Number(editedQty[item.id] ?? item.edited_qty ?? getEffectiveQty(item));
          if (!Number.isInteger(qty) || qty < 0) throw new Error(`${item.part_no}: edited quantity must be a whole number.`);
          await updateTestOrderItemQty(item.id, qty);
        }
        await acceptTestOrderReviewEdits(order);
      }
      if (action === 'approveOriginal') await approveTestOrderWithOriginalQty(order);

      setMessage(action === 'acceptEdits' ? 'Approved with edited quantities.' : 'Approved with original quantities.');
      await refetch();
      navigate(-1);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Review action failed.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <PageCard eyebrow="Approvals" title="Approval Queue" description="Review, approve, reject, or send orders to final manager approval." hideHeading>
      <BlockingActionOverlay show={isBlockingAction} label={blockingLabel} />

      {!isReviewPage ? <div className="approval-reference approval-unified-panel">
        <header className="approval-unified-header"><span className="approval-unified-header-icon" aria-hidden="true">▣</span><h1>Approval Queue</h1>
          <div className="approval-group-tabs" aria-label="Order category">{(['customer', 'stock'] as const).map(group => <button key={group} type="button" aria-pressed={orderGroup === group} onClick={() => { setOrderGroup(group); setWarrantyFilter(''); setPage(1); }}>{group === 'customer' ? 'Customer' : 'Stock'} <span>({pendingOrders.filter(o => groupOf(o) === group).length})</span></button>)}</div>
        </header>
        <div className="mb-2 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <input
            className="min-h-[44px] rounded-md border border-[#263244] bg-[#0b1020] px-2.5 py-2 text-sm text-white outline-none focus:border-[#82C8E5] md:min-h-0 md:py-1.5 md:text-xs lg:w-96"
            placeholder="Search order, branch, customer, machine, approver"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            disabled={isBlockingAction}
          />
          <div className="approval-filters">
            {orderGroup === 'customer' && <select aria-label="Warranty status" value={warrantyFilter} onChange={e => setWarrantyFilter(e.target.value)}><option value="">Warranty · All</option><option value="UW">U/W</option><option value="BW">B/W</option></select>}
            <select aria-label="Type" value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}><option value="">Type · All</option>{Array.from(new Set(pendingOrders.map(o=>o.order_type))).filter(Boolean).map(v=><option key={v} value={v}>{v}</option>)}</select>
            <select aria-label="Branch" value={branchFilter} onChange={e=>setBranchFilter(e.target.value)}><option value="">Branch · All</option>{Array.from(new Set(pendingOrders.map(o=>o.branch))).filter(Boolean).map(v=><option key={v} value={v}>{v}</option>)}</select>
            <div className="approval-value-filter"><label>Value <input type="number" min="0" aria-label="Minimum order value" placeholder="Min" value={minValue} onChange={e=>setMinValue(e.target.value)}/></label><input type="number" min="0" aria-label="Maximum order value" placeholder="Max" value={maxValue} onChange={e=>setMaxValue(e.target.value)}/></div>
          </div>
          {message ? <p className="text-xs text-[#c7d2df]">{message}</p> : null}
        </div>

        {isLoading ? <p className="text-xs text-[#c7d2df]">Loading approvals...</p> : null}

        <div className="space-y-2 md:hidden">
          {pageRows.map((order) => {
            const isManagerQueue = isManagerApprovalStage(order);
            const displayStatus = isManagerQueue ? 'pending_manager_approval' : order.status;
            const totalQty = getOrderTotalQty(order);
            const totalValue = getOrderTotalValue(order);
            const isMenuOpen = openActionMenuId === order.id;
            const approveAction = (role === 'manager' || role === 'director') ? 'managerApprove' : isManagerQueue ? 'managerApprove' : 'approve';
            const rejectAction = (role === 'manager' || role === 'director') ? 'managerReject' : isManagerQueue ? 'managerReject' : 'reject';
            const approveLabel = (role === 'manager' || role === 'director') ? 'Approve' : isManagerQueue ? 'Manager Approve' : 'Approve';

            return (
              <div key={order.id} className="relative rounded-2xl border border-[#d9dee7] bg-white p-3 shadow-sm">
                <button type="button" className="w-full text-left" onClick={() => navigate(`/orders/${order.id}`)}>
                  <div className="flex items-start justify-between gap-2 pr-10">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black text-[#0f172a]">{order.final_order_no || order.order_no}</p>
                      {order.final_order_no ? <p className="text-[10px] font-semibold text-[#667085]">Temp {order.order_no}</p> : null}
                    </div>
                    <StatusBadge status={displayStatus} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#667085]">
                    <span>{formatDateTime(order.created_at)}</span><span>•</span><span>{order.branch}</span><span>•</span><OrderTypeBadge type={order.order_type} />
                  </div>
                  <p className="mt-2 truncate text-xs font-semibold text-[#0f172a]">{getOrderForLabel(order)}{order.machine_no ? ` • ${order.machine_no}` : ''}</p>
                  <p className="mt-1 truncate text-[11px] text-[#667085]">Approver: {order.approver?.full_name ?? '-'}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#f8fbff] p-2 text-center text-xs">
                    <div><p className="text-[10px] uppercase text-[#667085]">Qty</p><p className="font-black text-[#0f172a]">{totalQty}</p></div>
                    <div><p className="text-[10px] uppercase text-[#667085]">Value</p><p className="font-black text-[#0f172a]">{formatMoney(totalValue)}</p></div>
                  </div>
                </button>

                <div className="absolute right-3 top-3" onClick={(event) => event.stopPropagation()}>
                  <button
                    type="button"
                    aria-label={`Actions for ${order.order_no}`}
                    aria-expanded={isMenuOpen}
                    disabled={isBlockingAction}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#cbd5e1] bg-white text-lg font-black leading-none text-[#334155] shadow-sm transition hover:bg-[#f8fafc] focus:outline-none focus:ring-2 focus:ring-[#82C8E5]/40 disabled:opacity-40"
                    onClick={() => setOpenActionMenuId((current) => current === order.id ? '' : order.id)}
                  >⋮</button>
                  {isMenuOpen ? (
                    <div className="absolute right-0 top-9 z-40 w-40 overflow-hidden rounded-lg border border-[#cbd5e1] bg-white py-1 text-left shadow-xl">
                      <button type="button" className="block w-full px-3 py-2 text-left text-xs font-bold text-[#1d4ed8] hover:bg-[#eff6ff]" onClick={() => { setOpenActionMenuId(''); navigate(`/approvals/review/${order.id}`); }}>Review</button>
                      {(role !== 'manager' && role !== 'director') ? <>
                        <button type="button" className="block w-full px-3 py-2 text-left text-xs font-bold text-[#0f766e] hover:bg-[#ecfdf5]" onClick={() => void runAction(order, approveAction)}>{approveLabel}</button>
                        <div className="mx-2 border-t border-[#e2e8f0]" />
                        <button type="button" className="block w-full px-3 py-2 text-left text-xs font-bold text-[#dc2626] hover:bg-[#fef2f2]" onClick={() => void runAction(order, rejectAction)}>Reject</button>
                      </> : null}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
          {visibleOrders.length === 0 ? <p className="rounded-xl border border-[#d9dee7] bg-white p-3 text-xs text-[#667085]">No pending orders found.</p> : null}
        </div>

        <div className="approval-unified-table hidden overflow-visible md:block">
          <table className="w-full min-w-[980px] border-collapse text-left text-[11px]">
            <thead className="bg-gradient-to-b from-[#06b5bd] via-[#078ca2] to-[#075477] text-[10px] uppercase tracking-[0.04em] text-white">
              <tr>
                <th className="px-2.5 py-2">Date & Time</th>
                <th className="px-2.5 py-2">Order No</th>
                <th className="px-2.5 py-2">Branch</th>
                <th className="px-2.5 py-2">Type</th>
                <th className="px-2.5 py-2">For</th>
                <th className="px-2.5 py-2 text-right">Qty</th>
                <th className="px-2.5 py-2 text-right">Value</th>
                <th className="px-2.5 py-2">Approver</th>
                <th className="px-2.5 py-2">Status</th>
                <th className="w-14 px-2 py-2 text-center">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#e2e8f0] bg-[#f8fafc]">
              {pageRows.map((order) => {
                const isManagerQueue = isManagerApprovalStage(order);
                const displayStatus = isManagerQueue ? 'pending_manager_approval' : order.status;
                const approveAction = (role === 'manager' || role === 'director') ? 'managerApprove' : isManagerQueue ? 'managerApprove' : 'approve';
                const rejectAction = (role === 'manager' || role === 'director') ? 'managerReject' : isManagerQueue ? 'managerReject' : 'reject';
                const approveLabel = (role === 'manager' || role === 'director') ? 'Approve' : isManagerQueue ? 'Manager Approve' : 'Approve';
                const totalQty = getOrderTotalQty(order);
                const totalValue = getOrderTotalValue(order);

                return (
                  <tr key={order.id} className="cursor-pointer text-[#152238] transition-colors odd:bg-white even:bg-[#f4f7fb] hover:!bg-[#d9f9fc] focus-within:bg-[#d9f9fc]" onClick={() => navigate(`/orders/${order.id}`)} title="Click to open order detail">
                    <td className="whitespace-nowrap px-2.5 py-2 text-[#334155]">{formatDateTime(order.created_at)}</td>
                    <td className="px-2.5 py-2 font-bold leading-4 text-[#0f172a]">
                      <div>{order.final_order_no || order.order_no}</div>
                      {order.final_order_no ? <div className="text-[10px] font-semibold text-[#64748b]">Temp {order.order_no}</div> : null}
                    </td>
                    <td className="px-2.5 py-2 text-[#334155]">{order.branch}</td>
                    <td className="approval-type-cell px-2.5 py-2"><OrderTypeBadge type={order.order_type} /></td>
                    <td className="max-w-[220px] truncate px-2.5 py-2 text-[#334155]" title={getOrderForLabel(order)}>{getOrderForLabel(order)}</td>
                    <td className="px-2.5 py-2 text-right font-bold text-[#0f172a]">{totalQty}</td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-right font-bold text-[#0f172a]">{formatMoney(totalValue)}</td>
                    <td className="max-w-[190px] truncate px-2.5 py-2 text-[#334155]" title={order.approver?.full_name ?? '-'}>{order.approver?.full_name ?? '-'}</td>
                    <td className="approval-status-cell px-2.5 py-2"><StatusBadge status={displayStatus} /></td>
                    <td className="relative px-2 py-1.5 text-center" onClick={(event) => event.stopPropagation()}>
                      <div className="approval-direct-actions">
                        {(role !== 'manager' && role !== 'director') ? <>
                          <button type="button" className="approval-approve" disabled={isBlockingAction} onClick={() => void runAction(order, approveAction)}>{approveLabel}</button>
                          <button type="button" className="approval-reject" disabled={isBlockingAction} onClick={() => void runAction(order, rejectAction)}>Reject</button>
                        </> : null}
                        <button type="button" className="approval-review" disabled={isBlockingAction} onClick={() => navigate(`/approvals/review/${order.id}`)}>Review</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visibleOrders.length === 0 ? <p className="p-2.5 text-xs text-[#64748b]">No pending orders found.</p> : null}
        </div>
        <nav aria-label="Approval queue pagination" className="approval-unified-pagination flex flex-wrap items-center justify-between gap-3 px-3 py-3 text-xs">
          <span aria-live="polite">Showing {visibleOrders.length === 0 ? 0 : (currentPage - 1) * fullscreenPageSize + 1} – {Math.min(currentPage * fullscreenPageSize, visibleOrders.length)} of {visibleOrders.length} entries</span>
          <div className="flex items-center overflow-hidden rounded-xl border border-[#e2e8f0] bg-white shadow-sm">
            <button type="button" aria-label="Previous page" className="min-h-9 min-w-9 px-2 font-bold disabled:opacity-35" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>‹</button>
            {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNumber) => (
              <button key={pageNumber} type="button" aria-label={`Page ${pageNumber}`} aria-current={currentPage === pageNumber ? 'page' : undefined} className={`min-h-9 min-w-9 rounded-lg px-2 font-semibold ${currentPage === pageNumber ? 'bg-gradient-to-b from-[#a855f7] to-[#6b21a8] text-white shadow-sm' : 'text-[#172554] hover:bg-[#eff6ff]'}`} onClick={() => setPage(pageNumber)}>{pageNumber}</button>
            ))}
            <button type="button" aria-label="Next page" className="min-h-9 min-w-9 px-2 font-bold disabled:opacity-35" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>›</button>
          </div>
        </nav>
      </div> : null}

      {isReviewPage ? (
        <div className="rounded-lg border border-[#263244] bg-[#0b1020] p-3">
          <header className="approval-review-header mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h1 className="approval-review-title text-xs font-semibold uppercase tracking-[0.1em]">Item Review</h1>
              {reviewQuery.data ? (
                <span className="approval-review-gloss approval-review-order-badge">
                  {reviewQuery.data.order.order_no} • {reviewQuery.data.order.branch}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button type="button" className="approval-review-back" disabled={isBlockingAction} onClick={() => navigate(-1)}>Back</button>
              {reviewQuery.data ? (
                <>
                  <button type="button" className="approval-review-gloss approval-review-accept" style={{ color: "#ffffff", WebkitTextFillColor: "#ffffff" }} disabled={isBlockingAction} onClick={() => void runReviewOrderAction('acceptEdits')}>Accept Edits &amp; Approve</button>
                  <button type="button" className="approval-review-gloss approval-review-original" disabled={isBlockingAction} onClick={() => void runReviewOrderAction('approveOriginal')}>Approve Original Qty</button>
                </>
              ) : null}
            </div>
          </header>
          {reviewQuery.isLoading ? <p className="text-xs text-[#c7d2df]">Loading item review...</p> : null}
          
          <div className="overflow-hidden rounded-md border border-[#263244]">
            <table className="w-full min-w-[1080px] border-collapse text-left text-xs">
              <thead className="bg-[#111827] text-[10px] uppercase tracking-[0.12em] text-[#c7d2df]">
                <tr><th className="px-2.5 py-2">Part No</th><th className="px-2.5 py-2">Description</th><th className="px-2.5 py-2 text-right">Qty</th><th className="px-2.5 py-2 text-right">Prev 30D</th><th className="px-2.5 py-2 text-right">Edited</th><th className="px-2.5 py-2 text-right">DNP</th><th className="px-2.5 py-2 text-right">Value</th></tr>
              </thead>
              <tbody className="divide-y divide-[#263244]">
                {reviewQuery.data?.items.map((item) => (
                  <tr key={item.id} className="bg-[#111827]">
                    <td className="px-2.5 py-2 font-bold text-[#0f172a]">{item.part_no}</td>
                    <td className="px-2.5 py-2 text-[#334155]">{item.description || '-'}</td>
                    <td className="px-2.5 py-2 text-right text-[#334155]">{item.qty}</td>
                    <td className="px-2.5 py-2 text-right text-[#334155]">{item.previous_30d_qty ?? 0}</td>
                    <td className="px-2.5 py-2 text-right">
                      <div className="approval-review-qty-stepper">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          aria-label={`Edited quantity for ${item.part_no}`}
                          className="approval-review-qty-input approval-review-qty-stepper-input w-20 rounded-md px-2 py-1 text-right text-xs outline-none"
                          value={editedQty[item.id] ?? String(item.edited_qty ?? getEffectiveQty(item))}
                          disabled={isBlockingAction}
                          onChange={(event) => setEditedQty((current) => ({ ...current, [item.id]: event.target.value }))}
                        />
                        <div className="approval-review-qty-stepper-buttons">
                          <button type="button" aria-label={`Increase edited quantity for ${item.part_no}`} disabled={isBlockingAction} onClick={() => setEditedQty((current) => {
                            const raw = current[item.id] ?? String(item.edited_qty ?? getEffectiveQty(item));
                            const parsed = Number(raw);
                            if (raw.trim() === '' || !Number.isFinite(parsed)) return current;
                            return { ...current, [item.id]: String(Math.max(0, Math.floor(parsed) + 1)) };
                          })}>▲</button>
                          <button type="button" aria-label={`Decrease edited quantity for ${item.part_no}`} disabled={isBlockingAction || Number(editedQty[item.id] ?? String(item.edited_qty ?? getEffectiveQty(item))) <= 0} onClick={() => setEditedQty((current) => {
                            const raw = current[item.id] ?? String(item.edited_qty ?? getEffectiveQty(item));
                            const parsed = Number(raw);
                            if (raw.trim() === '' || !Number.isFinite(parsed)) return current;
                            return { ...current, [item.id]: String(Math.max(0, Math.ceil(parsed) - 1)) };
                          })}>▼</button>
                        </div>
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-right text-[#334155]">{item.dnp ?? 0}</td>
                    <td className="px-2.5 py-2 text-right"><span className="approval-review-gloss approval-review-value" style={{ display: "inline-flex", alignItems: "center", borderRadius: 999, padding: "3px 10px", color: "#ffffff", WebkitTextFillColor: "#ffffff", background: "linear-gradient(180deg,#55d3d2 0%,#11a6aa 36%,#008f95 70%,#006d73 100%)", border: "1px solid #00757a", boxShadow: "inset 0 2px 1px #ffffff85,inset 0 -2px 2px #003f4660,0 2px 4px #00565b33" }}>₹{getEffectiveValue(item).toFixed(2)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <ApprovalOverrideConfirm
        open={!!pendingOverride}
        approverName={pendingOverride?.order.approver?.full_name || 'The selected super approver'}
        orderNo={pendingOverride?.order.order_no}
        busy={!!busyId}
        onCancel={() => setPendingOverride(null)}
        onConfirm={() => (pendingOverride ? void runAction(pendingOverride.order, pendingOverride.action, true) : undefined)}
      />
    </PageCard>
  );
}
