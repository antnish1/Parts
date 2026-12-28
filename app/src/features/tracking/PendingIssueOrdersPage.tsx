import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, ClipboardList, Clock3, Package, Search, Settings, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useAuth } from '../../auth/useAuth';
import { PageCard } from '../../components/ui/PageCard';
import { getPendingIssueOrderParts, getPendingIssueOrders, type PendingIssueOrder } from '../../services/pendingIssue.service';
import { IssueOrderPartsDialog } from './IssueOrderPartsDialog';
import './PendingIssueOrdersPage.css';

function money(value: number) { return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`; }
function dateLabel(value: string | null) { return value ? new Date(value).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'; }
function ageLabel(days: number) { return days === 0 ? 'Today' : `${days} Day${days === 1 ? '' : 's'}`; }
function excelDate(value: string | null) { return value ? new Date(value) : ''; }
function fileDate() { return new Date().toLocaleDateString('en-GB').replace(/\//g, '-'); }
function configureSheet(sheet: XLSX.WorkSheet, widths: number[]) {
  sheet['!cols'] = widths.map((wch) => ({ wch }));
  if (sheet['!ref']) sheet['!autofilter'] = { ref: sheet['!ref'] };
  (sheet as XLSX.WorkSheet & { '!freeze'?: unknown })['!freeze'] = { xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft', state: 'frozen' };
}
function writeWorkbook(rows: Record<string, unknown>[], sheetName: string, filename: string, widths: number[]) {
  const sheet = XLSX.utils.json_to_sheet(rows, { cellDates: true, dateNF: 'dd/mm/yyyy hh:mm' });
  configureSheet(sheet, widths);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  XLSX.writeFile(workbook, filename, { cellDates: true });
}

// UNIFIED_PENDING_ISSUE_V2: keep one dashboard/table and one selective issue dialog.
type AgeFilter = 'all' | '0-2' | '3-7' | 'over-7';
type IssueView = 'pending' | 'partially_issued';

type ExportMode = 'orders' | 'parts' | null;

export function PendingIssueOrdersPage() {
  const PAGE_SIZE = 15;
  const navigate = useNavigate();
  const { role } = useAuth();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<PendingIssueOrder | null>(null);
  const [message, setMessage] = useState('');
  const [exporting, setExporting] = useState<ExportMode>(null);

  const view: IssueView = params.get('view') === 'partially_issued' ? 'partially_issued' : 'pending';
  const search = params.get('q') ?? '';
  const age = (params.get('age') ?? 'all') as AgeFilter;
  const type = params.get('type') ?? 'all';
  const branch = params.get('branch') ?? 'all';
  const requestedPage = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);

  const query = useQuery({ queryKey: ['pending-issue-orders'], queryFn: getPendingIssueOrders, staleTime: 30000, refetchOnWindowFocus: true });
  const allOrders = query.data ?? [];
  const pendingOrders = useMemo(() => allOrders.filter((order) => order.issue_status === 'pending'), [allOrders]);
  const partialOrders = useMemo(() => allOrders.filter((order) => order.issue_status === 'partially_issued'), [allOrders]);
  const orders = view === 'partially_issued' ? partialOrders : pendingOrders;
  const branches = useMemo(() => [...new Set(allOrders.map((order) => order.branch))].sort(), [allOrders]);
  const isBranch = role === 'branch';

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return orders.filter((order) => {
      const matchesSearch = !needle || [order.order_no, order.final_order_no, order.branch, order.customer_name, order.contact_no, order.machine_no, order.call_id]
        .some((value) => String(value ?? '').toLowerCase().includes(needle));
      const matchesAge = age === 'all' || (age === '0-2' && order.age_days <= 2) || (age === '3-7' && order.age_days >= 3 && order.age_days <= 7) || (age === 'over-7' && order.age_days > 7);
      const matchesType = type === 'all' || order.order_type.toLowerCase() === type;
      const matchesBranch = branch === 'all' || order.branch === branch;
      return matchesSearch && matchesAge && matchesType && matchesBranch;
    });
  }, [age, branch, orders, search, type]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, totalPages);
  const paginated = useMemo(() => filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE), [currentPage, filtered, PAGE_SIZE]);

  const totals = useMemo(() => {
    const calculate = (rows: PendingIssueOrder[]) => ({
      count: rows.length,
      value: rows.reduce((sum, order) => sum + order.pending_value, 0),
    });
    return {
      all: calculate(pendingOrders),
      '0-2': calculate(pendingOrders.filter((order) => order.age_days <= 2)),
      '3-7': calculate(pendingOrders.filter((order) => order.age_days >= 3 && order.age_days <= 7)),
      'over-7': calculate(pendingOrders.filter((order) => order.age_days > 7)),
      vor: calculate(pendingOrders.filter((order) => order.order_type.toLowerCase() === 'vor')),
      sop: calculate(pendingOrders.filter((order) => order.order_type.toLowerCase() === 'sop')),
      partial: calculate(partialOrders),
    };
  }, [pendingOrders, partialOrders]);

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (!value || value === 'all' || (key === 'page' && value === '1')) next.delete(key);
    else next.set(key, value);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  function chooseKpi(nextView: IssueView, nextAge: AgeFilter = 'all', nextType = 'all') {
    const next = new URLSearchParams(params);
    if (nextView === 'partially_issued') next.set('view', nextView); else next.delete('view');
    if (nextAge === 'all') next.delete('age'); else next.set('age', nextAge);
    if (nextType === 'all') next.delete('type'); else next.set('type', nextType);
    next.delete('page');
    setParams(next, { replace: true });
  }

  async function exportOrders() {
    if (!filtered.length) { setMessage('No matching orders to export.'); return; }
    try {
      setExporting('orders'); setMessage('');
      const rows = filtered.map((order) => ({
        'Age (Days)': order.age_days,
        'Received Date': excelDate(order.received_date),
        'Order No': order.order_no,
        'Final Order No': order.final_order_no ?? '',
        'Branch': order.branch,
        'Order Type': order.order_type,
        'Customer Name': order.customer_name ?? '',
        'Contact No': order.contact_no ?? '',
        'Machine No': order.machine_no ?? '',
        'Call ID': order.call_id ?? '',
        'Order Status': order.issue_status === 'partially_issued' ? 'Partially Issued' : 'Pending Issue',
        'Total Qty': order.total_qty,
        'Issued Qty': order.issued_qty,
        'Pending Qty': order.pending_qty,
        'Total Value': order.total_value,
        'Pending Value': order.pending_value,
      }));
      writeWorkbook(rows, 'Issue Orders', `Issue-Orders_${fileDate()}.xlsx`, [12, 20, 16, 18, 18, 12, 28, 16, 16, 16, 22, 12, 12, 12, 14, 14]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not export pending issue orders.');
    } finally { setExporting(null); }
  }

  async function exportOrdersWithParts() {
    if (!filtered.length) { setMessage('No matching orders to export.'); return; }
    try {
      setExporting('parts'); setMessage('');
      const parts = await getPendingIssueOrderParts(filtered.map((order) => order.id));
      const orderById = new Map(filtered.map((order) => [order.id, order]));
      const rows = parts.flatMap((part) => {
        const order = orderById.get(part.order_id);
        if (!order) return [];
        return [{
          'Age (Days)': order.age_days,
          'Received Date': excelDate(order.received_date),
          'Order No': order.order_no,
          'Final Order No': order.final_order_no ?? '',
          'Branch': order.branch,
          'Order Type': order.order_type,
          'Customer Name': order.customer_name ?? '',
          'Contact No': order.contact_no ?? '',
          'Machine No': order.machine_no ?? '',
          'Call ID': order.call_id ?? '',
          'Part No': part.part_no,
          'Description': part.description ?? '',
          'Original Qty': part.original_qty,
          'Edited Qty': part.edited_qty ?? '',
          'Effective Qty': part.effective_qty,
          'Original Value': part.item_value,
          'Edited Value': part.edited_value ?? '',
          'Effective Value': part.effective_value,
          'Billed Qty': part.billed_qty,
          'Received Qty': part.received_qty,
          'Item Status': part.item_status,
          'Issued Document Type': part.issued_document_type ?? '',
          'Issued Document No': part.issued_document_no ?? '',
          'Issued At': excelDate(part.issued_at),
        }];
      });
      if (!rows.length) { setMessage('No part rows were found for the matching pending issue orders.'); return; }
      writeWorkbook(rows, 'Issue - Parts', `Issue-Orders-With-Parts_${fileDate()}.xlsx`, [12, 20, 16, 18, 18, 12, 28, 16, 16, 16, 16, 34, 12, 12, 12, 14, 14, 14, 12, 12, 22, 20, 42, 20]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not export pending issue order parts.');
    } finally { setExporting(null); }
  }

  const cards: Array<{ key: string; label: string; data: { count: number; value: number }; onClick: () => void; active: boolean }> = [
    { key: 'all', label: 'Total Pending', data: totals.all, onClick: () => chooseKpi('pending'), active: view === 'pending' && age === 'all' && type === 'all' },
    { key: '0-2', label: 'Pending 0–2 Days', data: totals['0-2'], onClick: () => chooseKpi('pending', '0-2'), active: view === 'pending' && age === '0-2' && type === 'all' },
    { key: '3-7', label: 'Pending 3–7 Days', data: totals['3-7'], onClick: () => chooseKpi('pending', '3-7'), active: view === 'pending' && age === '3-7' && type === 'all' },
    { key: 'over-7', label: 'Pending Over 7 Days', data: totals['over-7'], onClick: () => chooseKpi('pending', 'over-7'), active: view === 'pending' && age === 'over-7' && type === 'all' },
    { key: 'vor', label: 'Pending VOR', data: totals.vor, onClick: () => chooseKpi('pending', 'all', 'vor'), active: view === 'pending' && age === 'all' && type === 'vor' },
    { key: 'sop', label: 'Pending SOP', data: totals.sop, onClick: () => chooseKpi('pending', 'all', 'sop'), active: view === 'pending' && age === 'all' && type === 'sop' },
    { key: 'partial', label: 'Partially Issued', data: totals.partial, onClick: () => chooseKpi('partially_issued'), active: view === 'partially_issued' },
  ];

  return (
    <PageCard eyebrow="Operations" title="Pending Issue Orders" description="" hideHeading>
      <section className="pending-issue-unified-container">
      <header className="pending-issue-page-header flex flex-wrap items-center gap-2">
          <h2 className="flex shrink-0 items-center gap-2 text-sm font-bold uppercase text-[#15374a]"><ClipboardList className="h-5 w-5 text-teal-600" />{view === 'partially_issued' ? 'Partially Issued Orders' : 'Pending Issue Orders'}</h2>
          <label className="relative min-w-0 w-full sm:w-[280px] xl:w-[300px]"><Search className="absolute left-3 top-2.5 h-4 w-4 text-[#64748b]" /><input value={search} onChange={(event) => updateParam('q', event.target.value)} className="h-9 w-full rounded-md border border-[#cbd5e1] bg-white pl-9 pr-3 text-sm outline-none focus:border-teal-600" aria-label="Search order, customer, mobile, machine or call ID" placeholder="Search orders..." /></label>
          <select aria-label="Order type" value={type} onChange={(event) => updateParam('type', event.target.value)} className="h-9 w-[110px] min-w-0 rounded-md border border-[#cbd5e1] bg-white px-2 text-sm"><option value="all">All Types</option><option value="vor">VOR</option><option value="sop">SOP</option></select>
          <select aria-label="Order aging" value={age} onChange={(event) => updateParam('age', event.target.value)} className="h-9 w-[110px] min-w-0 rounded-md border border-[#cbd5e1] bg-white px-2 text-sm"><option value="all">All Aging</option><option value="0-2">0–2 Days</option><option value="3-7">3–7 Days</option><option value="over-7">Over 7 Days</option></select>
          {!isBranch ? <select aria-label="Branch" value={branch} onChange={(event) => updateParam('branch', event.target.value)} className="h-9 w-[140px] max-w-full min-w-0 rounded-md border border-[#cbd5e1] bg-white px-2 text-sm"><option value="all">All Branches</option>{branches.map((name) => <option key={name} value={name}>{name}</option>)}</select> : null}
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" title="Export filtered order summary to Excel" aria-label="Export filtered order summary to Excel" disabled={Boolean(exporting) || !filtered.length} onClick={exportOrders} className="pending-issue-export-button pending-issue-export-orders inline-flex h-9 items-center justify-center gap-2 rounded-md border border-[#526477] bg-[#263545] px-3 text-xs font-semibold text-white hover:bg-[#34475b] disabled:cursor-not-allowed disabled:opacity-45"><ClipboardList className="h-4 w-4" /><span className="hidden sm:inline">Orders</span></button>
            <button type="button" title="Export filtered orders with related part rows to Excel" aria-label="Export filtered orders with related part rows to Excel" disabled={Boolean(exporting) || !filtered.length} onClick={exportOrdersWithParts} className="pending-issue-export-button pending-issue-export-parts inline-flex h-9 items-center justify-center gap-2 rounded-md bg-[#facc15] px-3 text-xs font-semibold text-[#111827] hover:bg-[#eabf0b] disabled:cursor-not-allowed disabled:opacity-45"><Package className="h-4 w-4" /><span className="hidden sm:inline">Orders + Parts</span></button>
          </div>
      </header>

      <div data-testid="unified-issue-kpis" className="pending-issue-summary-cards">
        {cards.map((card) => {
          const Icon = card.key === 'vor' || card.key === 'sop' ? Settings : card.key === 'partial' ? Package : card.key === 'over-7' ? Clock3 : CalendarDays;
          return <button key={card.key} type="button" onClick={card.onClick} aria-pressed={card.active} className={`pending-issue-summary-card pending-issue-summary-card--${card.key}${card.active ? ' is-selected' : ''}`}>
            <fieldset className="pending-issue-kpi-fieldset">
              <legend className="pending-issue-kpi-border-label">{card.key === '0-2' ? '0–2 Days' : card.key === '3-7' ? '3–7 Days' : card.key === 'over-7' ? 'Over 7 Days' : card.key === 'vor' ? 'VOR' : card.key === 'sop' ? 'SOP' : card.label} <strong>({card.data.count})</strong></legend>
              <span className="pending-issue-kpi-content">
                <span className="pending-issue-kpi-icon"><Icon aria-hidden="true" size={17} strokeWidth={2.5} /></span>
                <span className="pending-issue-kpi-amount">{money(card.data.value)}</span>
              </span>
            </fieldset>
          </button>;
        })}
      </div>

      {exporting ? <div className="mt-2 rounded-md border border-[#bbf7d0] bg-[#f0fdf4] px-2 py-1.5 text-xs font-semibold text-[#006c65]">{exporting === 'parts' ? 'Preparing Excel with related part rows…' : 'Preparing order Excel…'}</div> : null}
      {message ? <div className="mt-2 flex items-center justify-between rounded-md border border-[#b9d5ef] bg-[#eef7ff] px-2 py-1.5 text-xs text-[#0b4d8a]"><span>{message}</span><button type="button" onClick={() => setMessage('')}><X className="h-4 w-4" /></button></div> : null}
      {query.error ? <p className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">Could not load pending issue orders.</p> : null}

      <div data-testid="unified-issue-table" className="mt-3 overflow-hidden rounded-lg border border-[#cce6e7] bg-white">
        <div className="overflow-x-auto overflow-y-visible">
          <table className="pending-issue-records w-full min-w-[1100px] text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#ccecef] text-[10px] font-bold uppercase tracking-wide text-[#183b46]">
              <tr>
                <th className="px-2 py-1.5">Pending Days</th><th className="px-2 py-1.5">Received</th>
                <th className="px-2 py-1.5">Order</th><th className="px-2 py-1.5">Branch</th>
                <th className="px-2 py-1.5">Type</th><th className="px-2 py-1.5">Customer</th>
                <th className="px-2 py-1.5">Machine / Call</th><th className="px-2 py-1.5 text-right">Issued Qty</th>
                <th className="px-2 py-1.5 text-right">Pending Qty</th><th className="px-2 py-1.5 text-right">Pending Value</th>
                <th className="px-2 py-1.5">Status</th><th className="px-2 py-1.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {paginated.map((order) => (
                <tr key={order.id} onClick={() => navigate(`/orders/${order.id}`)}
                  className={`cursor-pointer border-t border-[#e2e8f0] transition odd:bg-white even:bg-[#f3f7fa] hover:!bg-[#e5f5f5]`}>
                  <td className="whitespace-nowrap px-2 py-1.5">
                    <span className={`pi-motion pi-gloss-badge pi-gloss-age rounded-full px-2 py-1 text-[10px] font-semibold ${order.age_days > 7 ? 'pi-pulse bg-red-100 text-red-700' : order.age_days >= 3 ? 'bg-amber-100 text-amber-800' : 'bg-[#dce8fc] text-[#2457a8]'}`}>{ageLabel(order.age_days)}</span>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-[#475569]">{dateLabel(order.received_date)}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 font-semibold text-[#15374a]">{order.final_order_no || order.order_no}</td>
                  <td className="whitespace-nowrap px-2 py-1.5">{order.branch}</td>
                  <td className="px-2 py-1.5"><span className={`pi-motion pi-gloss-badge pi-gloss-type inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${order.order_type.toLowerCase() === 'vor' ? 'bg-[#e7d9fb] text-[#7031b5]' : 'bg-[#d9eefa] text-[#226a9a]'}`}>{order.order_type}</span></td>
                  <td className="px-2 py-1.5"><p className="pi-two-line font-medium" title={order.customer_name || undefined}>{order.customer_name || '-'}</p><p className="pi-single-line text-[10px] text-[#64748b]" title={order.contact_no || undefined}>{order.contact_no || '-'}</p></td>
                  <td className="px-2 py-1.5"><p className="pi-two-line" title={order.machine_no || undefined}>{order.machine_no || '-'}</p><p className="pi-single-line text-[10px] text-[#64748b]" title={order.call_id || undefined}>{order.call_id || '-'}</p></td>
                  <td className="px-2 py-1.5 text-right font-semibold text-[#006c65]">{order.issued_qty}</td>
                  <td className="px-2 py-1.5 text-right font-bold text-[#15374a]">{order.pending_qty}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">{money(order.pending_value)}</td>
                  <td className="px-2 py-1.5"><span className={`pi-motion pi-gloss-badge pi-gloss-status pi-pulse whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-bold ${order.issue_status === 'partially_issued' ? 'bg-amber-100 text-amber-800' : 'bg-[#dce8fc] text-[#2457a8]'}`}>{order.issue_status === 'partially_issued' ? 'Partially Issued' : 'Pending Issue'}</span></td>
                  <td className="px-2 py-1.5 text-right">
                    <button type="button" onClick={(event) => { event.stopPropagation(); setSelected(order); setMessage(''); }}
                      className="pi-motion pi-action inline-flex h-8 whitespace-nowrap items-center gap-1 rounded-md border border-[#65aaa1] bg-white px-3 text-[11px] font-semibold text-[#006c65] hover:bg-[#effafa]">
                      <Package className="h-3.5 w-3.5" />Issue Parts
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!query.isLoading && (
          <div data-pending-issue-pagination className="flex flex-wrap items-center justify-between gap-2 border-t border-[#cce6e7] bg-[#f8fafc] px-2 py-1.5 text-xs text-[#475569]">
            <span>Showing {filtered.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length} orders</span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={currentPage <= 1} onClick={() => updateParam('page', String(currentPage - 1))}
                className="h-8 rounded-md border border-[#cbd5e1] bg-white px-3 font-semibold disabled:opacity-40">Previous</button>
              <span className="min-w-[76px] text-center font-semibold">Page {currentPage} of {totalPages}</span>
              <button type="button" disabled={currentPage >= totalPages} onClick={() => updateParam('page', String(currentPage + 1))}
                className="h-8 rounded-md border border-[#cbd5e1] bg-white px-3 font-semibold disabled:opacity-40">Next</button>
            </div>
          </div>
        )}
        {!query.isLoading && filtered.length === 0 && (
          <p className="p-10 text-center text-sm text-[#64748b]">No matching {view === 'partially_issued' ? 'partially issued' : 'pending issue'} orders.</p>
        )}
      </div>

      </section>

      {selected && (
        <IssueOrderPartsDialog
          orderId={selected.id}
          orderLabel={selected.final_order_no || selected.order_no}
          onClose={() => setSelected(null)}
          onIssued={async (result) => { setMessage(result); await query.refetch(); }}
        />
      )}
    </PageCard>
  );
}
