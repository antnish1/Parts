import './TadaDispatchDetailPage.css';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, CheckCheck, ChevronDown, MapPin, PackageCheck, ReceiptText, Pencil, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { Button } from '../../components/ui/Button';
import { PageCard } from '../../components/ui/PageCard';
import { deleteMissingTadaSvr, getTadaDispatch, receiveTadaDispatch, receiveMissingTadaSvr, type TadaReceiptResult } from '../../services/tada.service';
import { TadaDeveloperControls } from './TadaDeveloperControls';
import { getTadaStatusMeta, tadaLocationMeta, TadaMiniBadge, TadaStatusBadge } from './tadaUi';

const exceptionReasons = ['Not Found in Packet', 'Document Incomplete', 'Wrong SVR', 'Damaged / Unreadable', 'Other'];
const lateReceiptReasons = ['Received', 'Delete'];
const MOVEMENT_PAGE_SIZE = 15;
type ReceiptState = Record<string, { received: boolean; reason: string; remark: string }>;

function receiptBadge(value: boolean | null, missingReason?: string | null) {
  if (value === null) return <TadaMiniBadge className="tada-gloss-pending border-slate-200 bg-slate-50 text-slate-700">Pending</TadaMiniBadge>;
  if (value) return <TadaMiniBadge className="tada-gloss-received border-emerald-200 bg-emerald-50 text-emerald-800">Received</TadaMiniBadge>;
  return <TadaMiniBadge className="border-red-200 bg-red-50 text-red-800">{missingReason ? `Missing • ${missingReason}` : 'Not Received'}</TadaMiniBadge>;
}

export function TadaDispatchDetailPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { dispatchId = '' } = useParams();
  const { profile } = useAuth();
  const [receiptState, setReceiptState] = useState<ReceiptState>({});
  const [movementPage, setMovementPage] = useState(1);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!message || !['Receipt recorded successfully.', 'Missing SVR marked received at HQ. Original missing record retained.', 'Missing SVR row deleted successfully.'].includes(message)) return;
    const timeout = window.setTimeout(() => setMessage((current) => current === message ? '' : current), 3000);
    return () => window.clearTimeout(timeout);
  }, [message]);
  const [lateReceiptItemId, setLateReceiptItemId] = useState<string | null>(null);
  const [lateRemark, setLateRemark] = useState('');
  const [lateReason, setLateReason] = useState('');
  const [deleteMissingConfirmOpen, setDeleteMissingConfirmOpen] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['tada-dispatch', dispatchId], queryFn: () => getTadaDispatch(dispatchId), enabled: Boolean(dispatchId) });
  const dispatch = data?.dispatch;
  const allItems = Array.isArray(data?.items) ? data.items : [];
  const dispatchEvents = Array.isArray(data?.events) ? data.events : [];
  const movementPageCount = Math.max(1, Math.ceil(allItems.length / MOVEMENT_PAGE_SIZE));
  const currentMovementPage = Math.min(movementPage, movementPageCount);
  const movementStart = (currentMovementPage - 1) * MOVEMENT_PAGE_SIZE;
  const visibleMovementItems = allItems.slice(movementStart, movementStart + MOVEMENT_PAGE_SIZE);

  const receiptStage = useMemo<'HQ' | 'ACCOUNTS' | null>(() => {
    if (!dispatch || !profile) return null;
    if (dispatch.status === 'AWAITING_HQ_RECEIPT' && ['manager', 'director', 'developer'].includes(profile.role)) return 'HQ';
    if (['AWAITING_ACCOUNTS_RECEIPT', 'PARTIALLY_RECEIVED_HQ'].includes(dispatch.status) && ['accounts', 'director', 'developer'].includes(profile.role)) return 'ACCOUNTS';
    return null;
  }, [dispatch, profile]);

  const receiptItems = useMemo(() => receiptStage === 'ACCOUNTS' ? allItems.filter((item) => item.hq_received === true) : allItems, [allItems, receiptStage]);

  useEffect(() => {
    if (!receiptStage || !receiptItems.length) return;
    setReceiptState(Object.fromEntries(receiptItems.map((item) => [item.id, { received: true, reason: '', remark: '' }])));
  }, [receiptStage, receiptItems.length]);

  const receiveMutation = useMutation({
    mutationFn: (payload: { stage: 'HQ' | 'ACCOUNTS'; results: TadaReceiptResult[] }) => receiveTadaDispatch(dispatchId, payload.stage, payload.results),
    onSuccess: async () => {
      setMessage('Receipt recorded successfully.');
      await Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: ['tada-dispatches'] })]);
    },
    onError: (mutationError) => setMessage(mutationError instanceof Error ? mutationError.message : 'Unable to record receipt.'),
  });

  const lateReceiptMutation = useMutation({
    mutationFn: () => receiveMissingTadaSvr(lateReceiptItemId!, `Receipt reason: Received${lateRemark.trim() ? `\n${lateRemark.trim()}` : ''}`),
    onSuccess: async () => {
      setLateReceiptItemId(null);
      setLateRemark('');
      setLateReason('');
      setMessage('Missing SVR marked received at HQ. Original missing record retained.');
      await Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: ['tada-dispatches'] })]);
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : 'Late receipt failed.'),
  });

  const deleteMissingMutation = useMutation({
    mutationFn: () => deleteMissingTadaSvr(lateReceiptItemId!),
    onSuccess: async () => {
      const deletedWholeDispatch = allItems.length <= 1;
      setDeleteMissingConfirmOpen(false);
      setLateReceiptItemId(null);
      setLateRemark('');
      setLateReason('');
      await queryClient.invalidateQueries({ queryKey: ['tada-dispatches'] });
      if (deletedWholeDispatch) {
        navigate('/ta-da', { replace: true });
        return;
      }
      setMessage('Missing SVR row deleted successfully.');
      await refetch();
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : 'Unable to delete missing SVR row.'),
  });
  const canReceiveMissing = ['manager', 'developer'].includes(profile?.role ?? '');
  const lateReceiptItem = allItems.find((item) => item.id === lateReceiptItemId);
  const missingAction = (item: typeof allItems[number]) => (
    canReceiveMissing && item.hq_received === false && item.current_location === 'MISSING_HQ'
      ? <button type="button" title="Receive missing bill at HQ" aria-label={`Receive missing SVR ${item.svr_no} at HQ`}
          className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-md border border-emerald-300 text-emerald-800 hover:bg-emerald-50"
          onClick={() => { setLateRemark(''); setLateReason(''); setDeleteMissingConfirmOpen(false); setMessage(''); setLateReceiptItemId(item.id); }}>
          <Pencil className="h-3.5 w-3.5" />
        </button> : null
  );

  function setAll(received: boolean) {
    setReceiptState(Object.fromEntries(receiptItems.map((item) => [item.id, { received, reason: received ? '' : (receiptState[item.id]?.reason ?? ''), remark: receiptState[item.id]?.remark ?? '' }])));
  }

  function submitReceipt() {
    if (!receiptStage) return;
    const results = receiptItems.map((item) => ({
      svr_item_id: item.id,
      received: receiptState[item.id]?.received ?? true,
      exception_reason: receiptState[item.id]?.reason ?? '',
      remark: receiptState[item.id]?.remark ?? '',
    }));
    const invalid = results.find((item) => !item.received && !item.exception_reason.trim());
    if (invalid) return setMessage('Select a reason for every SVR marked Not Received.');
    receiveMutation.mutate({ stage: receiptStage, results });
  }

  if (isLoading) return <PageCard eyebrow="TA/DA Bills" title="Loading Dispatch" description="Loading the latest TA/DA movement details."><p className="text-xs font-bold text-[#64748b]">Loading TA/DA movement details…</p></PageCard>;
  if (error || !dispatch) return <PageCard eyebrow="TA/DA Bills" title="Dispatch Not Available" description="The requested TA/DA dispatch could not be loaded."><p className="text-xs font-bold text-[#b91c1c]">{error instanceof Error ? error.message : 'Unable to load dispatch.'}</p></PageCard>;

  const hqReceivedCount = allItems.filter((item) => item.hq_received === true).length;
  const accountsReceivedCount = allItems.filter((item) => item.accounts_received === true).length;
  const missingCount = allItems.filter((item) => item.hq_received === false || item.accounts_received === false).length;
  const statusMeta = getTadaStatusMeta(dispatch.status);

  return (
    <div className="tada-dossier">
      <header className="tada-detail-header"><h1>TA/DA Dispatch</h1><span className="tada-detail-id tada-detail-glossy-pill">{dispatch.dispatch_no}</span><span className="tada-detail-glossy-status"><TadaStatusBadge status={dispatch.status}/></span><div className="tada-detail-summary"><span className="tada-water-badge tada-water-blue">Sent: {allItems.length} claims</span><span className="tada-water-badge tada-water-green">HQ Verified: {hqReceivedCount}/{allItems.length}</span><span className="tada-water-badge tada-water-purple">Accounts: {accountsReceivedCount}/{hqReceivedCount}</span><span className="tada-water-badge tada-water-red">Exceptions: {missingCount}</span></div></header>
      <section className="tada-detail-meta-section"><h2 className="tada-detail-ribbon">Dispatch Details</h2><div className="tada-dossier-meta"><div><span>Date</span><strong>{dispatch.dispatch_date}</strong></div><div><span>Mode</span><strong>{dispatch.dispatch_mode} (ref: {dispatch.reference_no ?? '-'})</strong></div><div><span>Dispatched by</span><strong>{dispatch.dispatched_by}</strong></div><div><span>Office</span><strong>{dispatch.branch_name_snapshot}</strong></div></div></section>
      <main className="tada-dossier-main">
      {['developer', 'director'].includes(profile?.role ?? '') ? <TadaDeveloperControls dispatch={dispatch} items={allItems} onChanged={async () => { await Promise.all([refetch(), queryClient.invalidateQueries({ queryKey: ['tada-dispatches'] })]); }} onDispatchDeleted={() => navigate('/ta-da', { replace: true })} /> : null}

      {receiptStage ? <section className={`tada-receipt-section mt-2 rounded-xl border p-2.5 sm:p-3 ${receiptStage === 'ACCOUNTS' ? 'border-blue-200 bg-blue-50/70' : 'border-amber-200 bg-amber-50/70'}`}>
        <div className="tada-receipt-header flex items-center justify-between gap-2">
          <div className="tada-receipt-heading-actions">
            <PackageCheck className="h-4 w-4 shrink-0 text-[#1d4ed8]"/>
            <p className="text-xs font-black text-[#172033]">{receiptStage === 'HQ' ? 'HQ Receipt' : 'Accounts Receipt'}</p>
            <button type="button" className="tada-receipt-bulk-action tada-receipt-bulk-received" onClick={() => setAll(true)}><Check size={14} aria-hidden="true" />All Received</button>
            <button type="button" className="tada-receipt-bulk-action tada-receipt-bulk-clear" onClick={() => setAll(false)}><Trash2 size={14} aria-hidden="true" />Clear All</button>
          </div>
          <div className="tada-receipt-actions"><span className="shrink-0 rounded-full bg-white px-2 py-1 text-[10px] font-black text-[#172033]">{receiptItems.length} SVRs</span><Button className="tada-receipt-confirm" disabled={receiveMutation.isPending} onClick={submitReceipt}><CheckCheck className="h-4 w-4" />{receiveMutation.isPending ? 'Saving…' : `Confirm ${receiptStage === 'HQ' ? 'HQ' : 'Accounts'} Receipt`}</Button></div>
        </div>
        <div className="tada-receipt-table-scroll">
          <table className="tada-receipt-table">
            <thead><tr><th aria-label="Select SVR">✓</th><th>SVR NO.</th><th>ENGINEER</th><th>MACHINE</th><th>CUSTOMER</th><th>STATUS</th></tr></thead>
            <tbody>{receiptItems.map((item) => {
              const state = receiptState[item.id] ?? { received: true, reason: '', remark: '' };
              return <tr key={item.id} className={state.received ? '' : 'tada-receipt-not-received'}>
                <td><input type="checkbox" className="h-4 w-4 accent-[#2563eb]" aria-label={`Received SVR ${item.svr_no}`} checked={state.received} onChange={(event) => setReceiptState((current) => ({ ...current, [item.id]: { ...state, received: event.target.checked, reason: event.target.checked ? '' : state.reason } }))} /></td>
                <td className="font-black">{item.svr_no}</td>
                <td>{item.engineer_name_snapshot}</td>
                <td>{item.machine_no}</td>
                <td>{item.customer_name}</td>
                <td>{state.received ? <TadaMiniBadge className="tada-gloss-received border-emerald-200 bg-emerald-50 text-emerald-800">Received</TadaMiniBadge> : <TadaMiniBadge className="border-red-200 bg-red-50 text-red-800">Not Received</TadaMiniBadge>}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        {receiptItems.some((item) => !(receiptState[item.id]?.received ?? true)) ? <div className="tada-receipt-exceptions">{receiptItems.filter((item) => !(receiptState[item.id]?.received ?? true)).map((item) => {
          const state = receiptState[item.id] ?? { received: false, reason: '', remark: '' };
          return <div key={item.id} className="tada-receipt-exception-row"><strong>SVR {item.svr_no} · Not Received</strong><select aria-label={`Reason not received for SVR ${item.svr_no}`} value={state.reason} onChange={(event) => setReceiptState((current) => ({ ...current, [item.id]: { ...state, reason: event.target.value } }))}><option value="">Reason not received</option>{exceptionReasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}</select><input aria-label={`Remark for SVR ${item.svr_no}`} value={state.remark} onChange={(event) => setReceiptState((current) => ({ ...current, [item.id]: { ...state, remark: event.target.value } }))} placeholder="Remark (optional)" /></div>;
        })}</div> : null}
        {message ? <p className="mt-2 rounded-md bg-white/80 px-2 py-1.5 text-[11px] font-bold text-[#1e3a8a]">{message}</p> : null}
      </section> : null}

      {!receiptStage && message ? <p className="mt-2 rounded-md bg-[#ecfdf5] px-3 py-2 text-xs font-bold text-[#166534]">{message}</p> : null}

      <section className="tada-movement-section mt-2 rounded-xl border border-[#dbe3ec] bg-white p-2.5 sm:p-3">
        <div className="mb-2 flex items-center justify-between"><div className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-[#475569]"/><p className="text-xs font-black text-[#172033]">SVR Movement</p></div><span className="text-[10px] font-bold text-[#64748b]">{allItems.length} records</span></div>
        <div className="space-y-1.5 md:hidden">{visibleMovementItems.map((item) => {
          const location = tadaLocationMeta[item.current_location] ?? { label: item.current_location, badgeClass: 'border-slate-200 bg-slate-50 text-slate-700' };
          return <div key={item.id} className="rounded-lg border border-[#e2e8f0] p-2">
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="text-[11px] font-black text-[#172033]">{item.svr_no}</p><p className="truncate text-[10px] font-semibold text-[#475569]">{item.engineer_name_snapshot} • {item.machine_no}</p></div><TadaMiniBadge className={`${location.badgeClass} ${item.current_location === 'IN_TRANSIT_TO_HQ' ? 'tada-gloss-to-hq' : ''}`}>{location.label}</TadaMiniBadge></div>
            <div className="mt-1 grid grid-cols-2 gap-x-2 text-[10px] text-[#475569]"><p className="truncate">{item.customer_name}</p><p className="text-right">{item.date_from === item.date_to ? item.date_from : `${item.date_from} → ${item.date_to}`}</p></div>
            <div className="mt-1.5 flex flex-wrap gap-1"><span className="text-[9px] font-black uppercase text-[#64748b]">HQ</span>{receiptBadge(item.hq_received, item.hq_exception_reason)}{missingAction(item)}<span className="ml-1 text-[9px] font-black uppercase text-[#64748b]">Accounts</span>{item.hq_received !== true ? <TadaMiniBadge className="border-slate-200 bg-slate-50 text-slate-500">—</TadaMiniBadge> : receiptBadge(item.accounts_received, item.accounts_exception_reason)}</div>
          </div>;
        })}</div>
        <div className="hidden overflow-x-auto rounded-md border border-[#e2e8f0] md:block"><table className="w-full min-w-[1040px] border-collapse text-left text-xs"><thead className="bg-[#f8fafc] text-[10px] uppercase tracking-[0.08em] text-[#64748b]"><tr><th className="px-2.5 py-2">SVR</th><th className="px-2.5 py-2">Engineer</th><th className="px-2.5 py-2">Visit</th><th className="px-2.5 py-2">Machine</th><th className="px-2.5 py-2">Customer</th><th className="px-2.5 py-2">Location</th><th className="px-2.5 py-2">HQ</th><th className="px-2.5 py-2">Accounts</th></tr></thead><tbody className="divide-y divide-[#e2e8f0]">{visibleMovementItems.map((item) => {
          const location = tadaLocationMeta[item.current_location] ?? { label: item.current_location, badgeClass: 'border-slate-200 bg-slate-50 text-slate-700' };
          return <tr key={item.id}><td className="px-2.5 py-2 font-black text-[#172033]">{item.svr_no}</td><td className="px-2.5 py-2">{item.engineer_name_snapshot}</td><td className="px-2.5 py-2">{item.date_from === item.date_to ? item.date_from : `${item.date_from} → ${item.date_to}`}</td><td className="px-2.5 py-2 whitespace-nowrap font-bold">{item.machine_no}</td><td className="px-2.5 py-2">{item.customer_name}</td><td className="px-2.5 py-2"><TadaMiniBadge className={`${location.badgeClass} ${item.current_location === 'IN_TRANSIT_TO_HQ' ? 'tada-gloss-to-hq' : ''}`}>{location.label}</TadaMiniBadge></td><td className="px-2.5 py-2"><div className="flex items-center gap-1">{receiptBadge(item.hq_received, item.hq_exception_reason)}{missingAction(item)}</div></td><td className="px-2.5 py-2">{item.hq_received !== true ? '—' : receiptBadge(item.accounts_received, item.accounts_exception_reason)}</td></tr>;
        })}</tbody></table></div>
        <nav className="tada-movement-pagination" aria-label="SVR Movement pagination"><span>Showing {allItems.length ? movementStart + 1 : 0}–{Math.min(movementStart + MOVEMENT_PAGE_SIZE, allItems.length)} of {allItems.length} records</span><div className="tada-movement-pagination-actions"><button type="button" disabled={currentMovementPage === 1} onClick={() => setMovementPage((page) => Math.max(1, page - 1))}>Prev</button><span>Page {currentMovementPage} of {movementPageCount}</span><button type="button" disabled={currentMovementPage === movementPageCount} onClick={() => setMovementPage((page) => Math.min(movementPageCount, page + 1))}>Next</button></div></nav>
      </section>
          <details className="tada-dossier-timeline group mt-2 rounded-xl border border-[#dbe3ec] bg-white p-2.5 sm:p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2"><div className="flex items-center gap-1.5"><ReceiptText className="h-4 w-4 text-[#475569]"/><p className="text-xs font-black text-[#172033]">Traceability Timeline</p></div><div className="flex items-center gap-1 text-[10px] font-bold text-[#64748b]">{dispatchEvents.length} events <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180"/></div></summary>
        <div className="mt-2 space-y-1.5">{dispatchEvents.map((event) => <div key={event.id} className="flex min-w-0 items-center gap-2 overflow-x-auto rounded-md py-1"><span className="h-5 w-[3px] shrink-0 rounded-full bg-[#bfdbfe]" aria-hidden="true"/><span className="min-w-0 flex-1 whitespace-nowrap text-[11px] font-black text-[#172033]">{event.event_type.replace(/_/g, ' ')}</span><span className="min-w-0 flex-1 whitespace-nowrap text-[10px] text-[#64748b]">{event.actor_name_snapshot ?? 'System'}{event.actor_role_snapshot ? ` (${event.actor_role_snapshot})` : ''}</span><time dateTime={event.created_at} className="ml-auto shrink-0 whitespace-nowrap text-right text-[10px] text-[#64748b]">{new Date(event.created_at).toLocaleString()}</time></div>)}{!dispatchEvents.length ? <p className="text-xs text-[#64748b]">No timeline events yet.</p> : null}</div>
      </details>


      {lateReceiptItem ? <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Receive missing SVR at HQ">
        <div className="w-full max-w-sm rounded-xl bg-white p-4 shadow-xl">
          <h2 className="text-sm font-black text-slate-900">Receive missing bill at HQ</h2>
          <p className="mt-1 text-xs text-slate-600">SVR {lateReceiptItem.svr_no} • {lateReceiptItem.engineer_name_snapshot}</p>
          <p className="mt-2 text-xs text-red-700">Originally missing: {lateReceiptItem.hq_exception_reason || 'Not received'}</p>
          <p className="mt-1 text-[11px] text-slate-600">Confirm physical receipt. The original exception stays in the timeline, and Accounts must acknowledge separately.</p>
          <label htmlFor="late-svr-reason" className="mt-3 block text-[10px] font-bold text-slate-600">Receipt reason</label>
          <select id="late-svr-reason" value={lateReason} onChange={(event) => {
              const value = event.target.value;
              setLateReason(value);
              if (value === 'Delete') setDeleteMissingConfirmOpen(true);
            }}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-xs text-slate-900">
            <option value="">Select reason</option>
            {lateReceiptReasons.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
          </select>
          {lateReason === 'Received' ? <>
            <label htmlFor="late-svr-remark" className="mt-3 block text-[10px] font-bold text-slate-600">Receipt remark (optional)</label>
            <textarea id="late-svr-remark" maxLength={950} rows={2} value={lateRemark} onChange={(event) => setLateRemark(event.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 p-2 text-xs text-slate-900" placeholder="Received physically at HQ..." />
          </> : null}
          {lateReceiptMutation.isError ? <p className="mt-2 text-xs text-red-700">{lateReceiptMutation.error instanceof Error ? lateReceiptMutation.error.message : 'Unable to record receipt.'}</p> : null}
          {deleteMissingMutation.isError ? <p className="mt-2 text-xs text-red-700">{deleteMissingMutation.error instanceof Error ? deleteMissingMutation.error.message : 'Unable to delete missing SVR row.'}</p> : null}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" disabled={lateReceiptMutation.isPending || deleteMissingMutation.isPending} onClick={() => { setDeleteMissingConfirmOpen(false); setLateReceiptItemId(null); }}
              className="rounded-md border border-slate-300 px-3 py-2 text-xs font-bold">Cancel</button>
            {lateReason === 'Received' ? <button type="button" disabled={lateReceiptMutation.isPending} onClick={() => lateReceiptMutation.mutate()}
              className="rounded-md bg-emerald-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
              {lateReceiptMutation.isPending ? 'Recording…' : 'Confirm received at HQ'}
            </button> : null}
          </div>
        </div>
      </div> : null}

      {lateReceiptItem && deleteMissingConfirmOpen ? <div className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/65 p-4" role="dialog" aria-modal="true" aria-label="Confirm delete missing SVR">
        <div className="w-full max-w-xs rounded-xl bg-white p-4 shadow-2xl">
          <h2 className="text-sm font-black text-slate-900">Delete row?</h2>
          <p className="mt-2 text-xs leading-5 text-slate-600">Are you sure you want to delete this row?</p>
          <p className="mt-1 text-[11px] font-bold text-slate-500">SVR {lateReceiptItem.svr_no} • {lateReceiptItem.engineer_name_snapshot}</p>
          {allItems.length <= 1 ? <p className="mt-2 rounded-md bg-amber-50 px-2 py-1.5 text-[10px] font-bold leading-4 text-amber-800">This is the only SVR in the dispatch. Deleting it will remove the complete TA/DA dispatch.</p> : null}
          {deleteMissingMutation.isError ? <p className="mt-2 rounded-md bg-red-50 px-2 py-1.5 text-[10px] font-bold leading-4 text-red-700">{deleteMissingMutation.error instanceof Error ? deleteMissingMutation.error.message : 'Unable to delete missing SVR row.'}</p> : null}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" disabled={deleteMissingMutation.isPending} onClick={() => { setDeleteMissingConfirmOpen(false); setLateReason(''); }}
              className="rounded-md border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Cancel</button>
            <button type="button" disabled={deleteMissingMutation.isPending} onClick={() => deleteMissingMutation.mutate()}
              className="rounded-md bg-red-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
              {deleteMissingMutation.isPending ? 'Deleting…' : 'OK'}
            </button>
          </div>
        </div>
      </div> : null}
      </main>
    </div>
  );
}
