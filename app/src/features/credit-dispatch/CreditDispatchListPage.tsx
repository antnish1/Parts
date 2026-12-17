import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowDownUp, Check, CheckCircle2, Clock, CreditCard, Eye, FileSignature, IndianRupee, LayoutGrid, ListFilter, MoreHorizontal, Plus, RotateCcw, Search, Wallet, X, XCircle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../auth/useAuth';
import {
  addCreditDispatchPayment,
  getCreditDispatches,
  formatMoney,
  updateCreditDispatchApproval,
  type CreditDispatchApprovalAction,
  type CreditDispatchPaymentInput,
  type CreditDispatchRecord,
} from '../../services/creditDispatch.service';
import { creditDispatchProgressStatuses, getCreditDispatchProgressStatus, isCreditDispatchOverdue, canRecordCreditDispatchPayment } from '../../services/creditDispatchProgress';

const today = new Date().toISOString().slice(0, 10);
const paymentModes = ['Cash', 'UPI', 'Bank', 'Cheque', 'Adjustment', 'Other'] as const;
type PaymentMode = typeof paymentModes[number];

function statusClass(status: string) {
  if (status === 'Pending Accounts Approval') return 'cd-status cd-status--pending-approval';
  if (status === 'Pending Manager Approval') return 'cd-status cd-status--pending-manager';
  if (status.startsWith('Correction Requested')) return 'cd-status cd-status--correction';
  if (status.startsWith('Rejected by')) return 'cd-status cd-status--rejected';
  if (status === 'Payment Pending') return 'cd-status cd-status--pending-payment';
  if (status === 'Partial Payment') return 'cd-status cd-status--partial';
  if (status === 'Payment Overdue') return 'cd-status cd-status--overdue';
  if (status === 'Partial Payment - Overdue') return 'cd-status cd-status--partial-overdue';
  if (status === 'Closed') return 'cd-status cd-status--closed';
  return 'cd-status cd-status--neutral';
}

type KpiKey = 'Pending Approval' | 'Overdue' | 'Pending Payment' | 'Rejected' | 'Closed' | 'Correction' | 'All';

function matchesKpi(row: CreditDispatchRecord, key: KpiKey) {
  const status = getCreditDispatchProgressStatus(row);
  if (key === 'All') return true;
  if (key === 'Pending Approval') return status === 'Pending Accounts Approval' || status === 'Pending Manager Approval';
  if (key === 'Overdue') return status === 'Payment Overdue' || status === 'Partial Payment - Overdue';
  if (key === 'Pending Payment') return status === 'Payment Pending' || status === 'Partial Payment';
  if (key === 'Rejected') return status === 'Rejected by Accounts' || status === 'Rejected by Manager';
  if (key === 'Closed') return status === 'Closed';
  return status === 'Correction Requested by Accounts' || status === 'Correction Requested by Manager';
}

function KpiCard({ label, count, amount, icon: Icon, selected, onClick }: { label: KpiKey; count: number; amount: number; icon: typeof CreditCard; selected: boolean; onClick: () => void }) {
 const tone:Record<KpiKey,string> = {'Pending Approval':'ocean','Overdue':'amber','Pending Payment':'teal','Rejected':'coral','Closed':'mint','Correction':'slate','All':'navy'};
 return <button type="button" aria-pressed={selected} aria-label={`${label}: ${count} records, ${formatMoney(amount)} original credit`} title={`${label} · Original credit ${formatMoney(amount)}`}
  onClick={onClick} className={`cd-pro-kpi cd-pro-kpi--${tone[label]} ${selected?'cd-pro-kpi--active':''}`}>
  <Icon aria-hidden="true" size={16} className="cd-pro-kpi-icon"/><span className="cd-pro-kpi-copy"><span className="cd-pro-kpi-name">{label}</span><strong className="cd-pro-kpi-count">{count}</strong><small className="cd-pro-kpi-amount">{formatMoney(amount)}</small></span>
 </button>;
}

function formatCompactDate(value:string) {
 const parsed = new Date(value.length===10?value+'T12:00:00':value);
 return Number.isNaN(parsed.getTime())?value:new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric'}).format(parsed);
}
function Dialog({ title, description, children, onClose }: { title: string; description?: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end bg-slate-950/55 p-3 backdrop-blur-sm sm:items-center sm:justify-center" onMouseDown={onClose}>
      <section className="w-full rounded-[2rem] border border-slate-200 bg-white p-4 shadow-2xl sm:max-w-lg sm:p-5" onMouseDown={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-slate-950">{title}</h2>
            {description ? <p className="mt-1 text-sm font-semibold text-slate-500">{description}</p> : null}
          </div>
          <button type="button" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 text-slate-500" onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

function ApprovalDialog({ row, action, isBusy, onClose, onSubmit }: { row: CreditDispatchRecord; action: CreditDispatchApprovalAction; isBusy: boolean; onClose: () => void; onSubmit: (note: string) => void }) {
  const approvalStage = row.approval_status === 'Pending Accounts Approval' ? 'Accounts' : 'Manager';
  const [note, setNote] = useState(action === 'Approved' ? `Approved by ${approvalStage}.` : '');
  const [error, setError] = useState('');
  const needsNote = action !== 'Approved';
  const actionText = action === 'Approved' ? 'Approve Request' : action === 'Rejected' ? 'Reject Request' : 'Send for Correction';

  function submit() {
    if (needsNote && !note.trim()) {
      setError(action === 'Rejected' ? 'Rejection reason is required.' : 'Correction note is required.');
      return;
    }
    onSubmit(note.trim() || actionText);
  }

  return (
    <Dialog title={actionText} description={`${row.dispatch_no ?? row.customer_name} • ${formatMoney(row.credit_amount)}`} onClose={onClose}>
      <div className="rounded-2xl bg-slate-50 p-3 text-sm font-bold text-slate-700">
        Customer: {row.customer_name}<br />Branch: {row.branch}<br />Document: {row.document_type} {row.document_no || ''}
      </div>
      <label className="mt-4 block">
        <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">{needsNote ? 'Note / Reason' : 'Approval Note'}</span>
        <textarea className="min-h-28 w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm font-bold outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Enter note" />
      </label>
      {error ? <p className="mt-2 rounded-2xl bg-red-50 p-3 text-xs font-bold text-red-700">{error}</p> : null}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" onClick={onClose} disabled={isBusy}>Cancel</Button>
        <Button type="button" variant={action === 'Rejected' ? 'danger' : 'primary'} onClick={submit} disabled={isBusy}>{isBusy ? 'Saving...' : actionText}</Button>
      </div>
    </Dialog>
  );
}

function PaymentDialog({ row, isBusy, onClose, onSubmit }: { row: CreditDispatchRecord; isBusy: boolean; onClose: () => void; onSubmit: (input: CreditDispatchPaymentInput) => void }) {
  const [receivedAmount, setReceivedAmount] = useState('');
  const [receivedDate, setReceivedDate] = useState(today);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [referenceNo, setReferenceNo] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const inputClass = 'w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100';

  function submit() {
    const amount = Number(receivedAmount);
    if (!amount || amount <= 0) {
      setError('Enter a valid received amount.');
      return;
    }
    if (amount > Number(row.balance_amount)) {
      setError('Received amount cannot be greater than balance amount.');
      return;
    }
    if (!receivedDate) {
      setError('Received date is required.');
      return;
    }
    onSubmit({ dispatchId: row.id, receivedAmount: amount, receivedDate, paymentMode, referenceNo, remarks });
  }

  return (
    <Dialog title="Add Received Payment" description={`${row.dispatch_no ?? row.customer_name} • Balance ${formatMoney(row.balance_amount)}`} onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">Received Amount</span>
          <input className={inputClass} type="number" min="0" max={row.balance_amount} value={receivedAmount} onChange={(event) => setReceivedAmount(event.target.value)} placeholder="0" />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">Received Date</span>
          <input className={inputClass} type="date" value={receivedDate} onChange={(event) => setReceivedDate(event.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">Payment Mode</span>
          <select className={inputClass} value={paymentMode} onChange={(event) => setPaymentMode(event.target.value as PaymentMode)}>{paymentModes.map((mode) => <option key={mode} value={mode}>{mode}</option>)}</select>
        </label>
        <label className="block sm:col-span-2">
          <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">Reference No.</span>
          <input className={inputClass} value={referenceNo} onChange={(event) => setReferenceNo(event.target.value)} placeholder="UTR / Cheque No. / Receipt No." />
        </label>
        <label className="block sm:col-span-2">
          <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">Remarks</span>
          <textarea className={`${inputClass} min-h-24`} value={remarks} onChange={(event) => setRemarks(event.target.value)} placeholder="Optional remarks" />
        </label>
      </div>
      {error ? <p className="mt-3 rounded-2xl bg-red-50 p-3 text-xs font-bold text-red-700">{error}</p> : null}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" onClick={onClose} disabled={isBusy}>Cancel</Button>
        <Button type="button" onClick={submit} disabled={isBusy}>{isBusy ? 'Saving...' : 'Save Payment'}</Button>
      </div>
    </Dialog>
  );
}

type ActionProps = { row: CreditDispatchRecord; currentRole: string; canPay: boolean; canCorrect: boolean; currentBranch: string; currentProfileId: string; saloniCrossOfficePayments: boolean; isBusy: boolean; onApproval: (row: CreditDispatchRecord, action: CreditDispatchApprovalAction) => void; onPayment: (row: CreditDispatchRecord) => void; compact?: boolean };

function normalizeActionBranch(value: string | null | undefined) {
  return String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function canReviewStage(row: CreditDispatchRecord, role: string) {
  if (role === 'developer' || role === 'director') return row.approval_status === 'Pending Accounts Approval' || row.approval_status === 'Pending Manager Approval';
  if (role === 'accounts') return row.approval_status === 'Pending Accounts Approval';
  if (role === 'manager' || role === 'director') return row.approval_status === 'Pending Manager Approval';
  return false;
}

function RowActions({ row, currentRole, canPay, canCorrect, currentBranch, currentProfileId, saloniCrossOfficePayments, isBusy, onApproval, onPayment, compact }: ActionProps) {
  const showCorrection = canCorrect && ['Correction Requested by Accounts', 'Correction Requested by Manager'].includes(row.approval_status) && normalizeActionBranch(row.branch) === normalizeActionBranch(currentBranch);
  const showApproval = canReviewStage(row, currentRole);
  const showPayment = canRecordCreditDispatchPayment(row, { currentRole, canPay, currentBranch, currentProfileId, saloniCrossOfficePayments });

  if (showCorrection) return compact ? <Link to={`/credit-dispatch/${row.id}/edit`} className="cd-pro-icon-action cd-pro-icon-action--correct" aria-label="Edit and resubmit" title="Edit and resubmit"><RotateCcw size={16}/></Link> : <Link to={`/credit-dispatch/${row.id}/edit`}><Button type="button" className="cd-action cd-action--correct w-full"><RotateCcw className="h-4 w-4"/>Edit & Resubmit</Button></Link>;
  if (!showApproval && !showPayment) return <span className="text-xs font-medium text-slate-400">—</span>;
  const paymentAction = showPayment ? <Button type="button" className={compact ? 'cd-action cd-action--payment px-3 py-1.5 text-xs' : 'cd-action cd-action--payment w-full rounded-2xl'} disabled={isBusy} onClick={(event) => { event.stopPropagation(); onPayment(row); }}><IndianRupee className="h-4 w-4" />Add Payment</Button> : null;
  if (!showApproval) return compact ? <button type="button" className="cd-pro-icon-action cd-pro-icon-action--pay" disabled={isBusy} aria-label="Add Payment" title="Add Payment" onClick={()=>onPayment(row)}><Wallet size={16}/></button> : paymentAction;

  if (compact) {
    return <div className="cd-pro-row-actions" onClick={event=>event.stopPropagation()}>
      {showPayment?<button type="button" className="cd-pro-icon-action cd-pro-icon-action--pay" disabled={isBusy} aria-label="Add Payment" title="Add Payment" onClick={()=>onPayment(row)}><Wallet size={16} aria-hidden="true"/></button>:null}
      <details className="cd-review-menu cd-pro-review">
        <summary className="cd-pro-icon-action cd-pro-icon-action--review" aria-label="Review approval actions" title="Review approval actions"><CheckCircle2 size={16} aria-hidden="true"/></summary>
        <div className="cd-review-panel">
          <button type="button" className="cd-review-option cd-review-option--approve" disabled={isBusy} onClick={()=>onApproval(row,'Approved')}><Check size={14}/>Approve</button>
          <button type="button" className="cd-review-option cd-review-option--reject" disabled={isBusy} onClick={()=>onApproval(row,'Rejected')}><XCircle size={14}/>Reject</button>
          <button type="button" className="cd-review-option cd-review-option--correct" disabled={isBusy} onClick={()=>onApproval(row,'Correction Required')}><RotateCcw size={14}/>Send for Correction</button>
        </div>
      </details>
    </div>;
  }

  return (
    <div className="space-y-2">{paymentAction}<div className="cd-row-actions grid grid-cols-3 gap-2">
      <Button type="button" className="cd-action cd-action--approve px-2 py-1.5 text-[11px]" disabled={isBusy} onClick={() => onApproval(row, 'Approved')}><Check className="h-3.5 w-3.5" />Approve</Button>
      <Button type="button" variant="danger" className="cd-action cd-action--reject px-2 py-1.5 text-[11px]" disabled={isBusy} onClick={() => onApproval(row, 'Rejected')}><XCircle className="h-3.5 w-3.5" />Reject</Button>
      <Button type="button" variant="secondary" className="cd-action cd-action--correct px-2 py-1.5 text-[11px]" disabled={isBusy} onClick={() => onApproval(row, 'Correction Required')}><RotateCcw className="h-3.5 w-3.5" />Correct</Button>
    </div></div>
  );
}

function DispatchCard(props: ActionProps) {
  const { row } = props;
  const progressStatus = getCreditDispatchProgressStatus(row);
  const isOverdue = isCreditDispatchOverdue(progressStatus);
  return (
    <article className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="truncate text-sm font-black text-slate-950">{row.dispatch_no ?? 'Pending No.'}</p><p className="mt-1 truncate text-xs font-semibold text-slate-500">{row.branch} • {row.customer_type}</p></div>
        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.08em] ${statusClass(progressStatus)}`}>{progressStatus}</span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Customer</p><p className="mt-1 truncate font-bold text-slate-800">{row.customer_id ? <Link to={'/credit-dispatch/customers/ledger?id='+row.customer_id} onClick={event=>event.stopPropagation()} className="text-blue-700 hover:underline">{row.customer_name}</Link> : row.customer_name}</p><p className="text-xs font-semibold text-slate-500">{row.mobile_no}</p></div>
        <div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Document</p><p className="mt-1 truncate font-bold text-slate-800">{row.document_type}</p><p className="text-xs font-semibold text-slate-500">{row.document_no || 'No document no.'}</p></div>
      </div>
      <div className="mt-4 rounded-2xl bg-slate-50 p-3"><div className="grid grid-cols-3 gap-2 text-center"><div><p className="text-[10px] font-black uppercase text-slate-400">Credit</p><p className="text-sm font-black text-slate-950">{formatMoney(row.credit_amount)}</p></div><div><p className="text-[10px] font-black uppercase text-slate-400">Received</p><p className="text-sm font-black text-emerald-700">{formatMoney(row.total_received_amount)}</p></div><div><p className="text-[10px] font-black uppercase text-slate-400">Balance</p><p className="text-sm font-black text-red-700">{formatMoney(row.balance_amount)}</p></div></div></div>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3"><div className="flex items-center gap-2 text-xs font-bold text-slate-500">{isOverdue ? <AlertTriangle className="h-4 w-4 text-red-500" /> : <Clock className="h-4 w-4 text-blue-500" />}Due {row.due_date}</div><span className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.08em] ${statusClass(progressStatus)}`}>{progressStatus}</span></div>
      {row.rejection_reason ? <p className="mt-3 rounded-2xl bg-red-50 p-3 text-xs font-bold text-red-700">Rejected: {row.rejection_reason}</p> : null}
      {row.correction_note ? <p className="mt-3 rounded-2xl bg-orange-50 p-3 text-xs font-bold text-orange-700">Correction: {row.correction_note}</p> : null}
      <div className="mt-4 border-t border-slate-100 pt-3"><RowActions {...props} /></div>
    </article>
  );
}

function formatCreatedAt(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { date: '-', time: '' };
  return {
    date: new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(date),
    time: new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit' }).format(date),
  };
}

function getDueInDays(row: CreditDispatchRecord) {
  if (getCreditDispatchProgressStatus(row) === 'Closed') return { label: 'Closed', tone: 'text-emerald-700' };
  const due = new Date(row.due_date + 'T00:00:00');
  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);
  const days = Math.round((due.getTime() - todayDate.getTime()) / 86400000);
  if (days < 0) return { label: `Overdue by ${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`, tone: 'text-red-700' };
  if (days === 0) return { label: 'Due today', tone: 'text-orange-700' };
  if (days <= 7) return { label: `Due in ${days} day${days === 1 ? '' : 's'}`, tone: 'text-amber-700' };
  return { label: `Due in ${days} days`, tone: 'text-slate-600' };
}

type SortKey = 'due'|'balance'|'newest';
function DesktopTable({ rows, actionProps, density, showCreated, onQuickView }: { rows: CreditDispatchRecord[]; actionProps: Omit<ActionProps, 'row'>; density:'compact'|'comfortable'; showCreated:boolean; onQuickView:(row:CreditDispatchRecord)=>void }) {
 return <div className="cd-pro-table-viewport hidden xl:block" data-density={density}>
  <table className="cd-pro-table">
   <thead><tr><th>Dispatch / Branch</th><th>Customer</th><th>Document</th><th className="cd-pro-num">Credit</th><th className="cd-pro-num">Balance</th>{showCreated&&<th>Created</th>}<th>Due</th><th>Priority</th><th>Status</th><th className="cd-pro-action-head">Actions</th></tr></thead>
   <tbody>{rows.map(row=>{
    const due=getDueInDays(row),status=getCreditDispatchProgressStatus(row);
    return <tr key={row.id}>
      <td><div className="cd-pro-cell-primary"><Link to={`/credit-dispatch/${row.id}`} title={row.dispatch_no||'View dispatch'} className="cd-pro-link">{row.dispatch_no||'Pending No.'}</Link></div><div className="cd-pro-cell-muted">{row.branch.replace(/_/g,' ')}</div></td>
      <td><div className="cd-pro-cell-primary cd-pro-ellipsis" title={row.customer_name}>{row.customer_id?<Link className="cd-pro-link" to={'/credit-dispatch/customers/ledger?id='+row.customer_id}>{row.customer_name}</Link>:row.customer_name}</div><div className="cd-pro-cell-muted cd-pro-ellipsis">{row.mobile_no} · {row.customer_type}</div></td>
      <td><div className="cd-pro-cell-primary">{row.document_type}</div><div className="cd-pro-cell-muted">{row.document_no||'—'}</div></td>
      <td className="cd-pro-num">{formatMoney(row.credit_amount)}</td><td className="cd-pro-num cd-pro-balance">{formatMoney(row.balance_amount)}</td>
      {showCreated&&<td><div>{formatCompactDate(row.created_at)}</div><div className="cd-pro-cell-muted">{formatCreatedAt(row.created_at).time}</div></td>}
      <td className="cd-pro-date">{formatCompactDate(row.due_date)}</td>
      <td><span className={`cd-pro-priority ${due.tone}`}>{due.label}</span></td>
      <td><span className={`cd-status cd-pro-status ${statusClass(status)}`} title={status}>{status}</span></td>
      <td><div className="cd-pro-row-actions"><button type="button" className="cd-pro-icon-action cd-pro-icon-action--view" aria-label={`Quick view ${row.dispatch_no||row.customer_name}`} title="Quick view" onClick={()=>onQuickView(row)}><Eye size={16}/></button><RowActions row={row} {...actionProps} compact/></div></td>
    </tr>;
   })}</tbody>
  </table>
 </div>;
}

export function CreditDispatchListPage() {
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [kpiFilter, setKpiFilter] = useState<KpiKey>('Pending Approval');
  const [approvalTarget, setApprovalTarget] = useState<{ row: CreditDispatchRecord; action: CreditDispatchApprovalAction } | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<CreditDispatchRecord | null>(null);

  const dispatchQuery = useQuery({ queryKey: ['credit-dispatches'], queryFn: getCreditDispatches, refetchInterval: 30000 });
  const approvalMutation = useMutation({ mutationFn: (input: { id: string; action: CreditDispatchApprovalAction; note: string }) => updateCreditDispatchApproval(input.id, input.action, input.note, profile?.id), onSuccess: async () => { setApprovalTarget(null); await queryClient.invalidateQueries({ queryKey: ['credit-dispatches'] }); } });
  const paymentMutation = useMutation({ mutationFn: (input: CreditDispatchPaymentInput) => addCreditDispatchPayment(input), onSuccess: async () => { setPaymentTarget(null); await queryClient.invalidateQueries({ queryKey: ['credit-dispatches'] }); } });

  const rows = dispatchQuery.data ?? [];
  const kpiData = useMemo(() => {
    const keys: KpiKey[] = ['Pending Approval', 'Overdue', 'Pending Payment', 'Rejected', 'Closed', 'Correction', 'All'];
    return Object.fromEntries(keys.map((key) => {
      const matchingRows = rows.filter((row) => matchesKpi(row, key));
      return [key, {
        count: matchingRows.length,
        amount: matchingRows.reduce((sum, row) => sum + Number(row.credit_amount || 0), 0),
      }];
    })) as Record<KpiKey, { count: number; amount: number }>;
  }, [rows]);
  const currentRole = profile?.role ?? '';
  const canPay = ['branch', 'manager', 'director', 'admin', 'developer', 'super'].includes(currentRole);
  // Exact verified profile only; backend verifies the matching Supabase auth identity independently.
  const saloniCrossOfficePayments = currentRole === 'branch' && profile?.isActive === true && profile?.id === '6a4fad26-55bb-4894-a2cd-e2b2cfa070e8';
  const canCorrect = currentRole === 'branch';
  const isBusy = approvalMutation.isPending || paymentMutation.isPending;
  useEffect(() => { if (approvalMutation.isSuccess || paymentMutation.isSuccess) { void Promise.all([queryClient.invalidateQueries({queryKey:['credit-customers']}),queryClient.invalidateQueries({queryKey:['credit-customer-ledger']}),queryClient.invalidateQueries({queryKey:['credit-aging']})]); } }, [approvalMutation.isSuccess,paymentMutation.isSuccess,queryClient]);

  const filteredRows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return rows.filter((row) => {
      const progressStatus = getCreditDispatchProgressStatus(row);
      const matchesKpiFilter = matchesKpi(row, kpiFilter);
      const matchesStatus = statusFilter === 'All' || progressStatus === statusFilter;
      const matchesSearch = !q || [row.dispatch_no, row.branch, row.customer_name, row.customer_type, row.mobile_no, row.document_type, row.document_no, progressStatus, row.credit_amount, row.balance_amount].some((value) => String(value ?? '').toLowerCase().includes(q));
      return matchesKpiFilter && matchesStatus && matchesSearch;
    });
  }, [kpiFilter, rows, searchText, statusFilter]);

  const actionProps = { currentRole, canPay, canCorrect, saloniCrossOfficePayments, currentBranch: profile?.branch ?? '', currentProfileId: profile?.isActive === true ? profile.id : '', isBusy, onApproval: (row: CreditDispatchRecord, action: CreditDispatchApprovalAction) => setApprovalTarget({ row, action }), onPayment: (row: CreditDispatchRecord) => setPaymentTarget(row) };

  return (
    <div data-cd-theme="tracker" className="cd-shell cd-tracker w-full max-w-none space-y-4 pb-20 xl:pb-0">
      <div className="flex flex-col gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"><div><p className="text-[11px] font-black uppercase tracking-[0.18em] text-blue-600">Credit Dispatch</p><h1 className="mt-1 text-xl font-black text-slate-950">Payment Recovery Tracker</h1><p className="mt-1 text-sm font-semibold text-slate-500">Approve requests, record payments, and track pending receipts.</p></div>{currentRole === 'branch' ? <Link to="/credit-dispatch/new"><Button className="w-full sm:w-auto"><Plus className="h-4 w-4" />New Request</Button></Link> : null}</div>
      <div className="w-full overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex min-w-[1050px] divide-x divide-slate-200 sm:min-w-0">
          <KpiCard label="Pending Approval" count={kpiData['Pending Approval'].count} amount={kpiData['Pending Approval'].amount} icon={Clock} selected={kpiFilter === 'Pending Approval'} onClick={() => { setKpiFilter('Pending Approval'); setStatusFilter('All'); }} />
          <KpiCard label="Overdue" count={kpiData.Overdue.count} amount={kpiData.Overdue.amount} icon={AlertTriangle} selected={kpiFilter === 'Overdue'} onClick={() => { setKpiFilter('Overdue'); setStatusFilter('All'); }} />
          <KpiCard label="Pending Payment" count={kpiData['Pending Payment'].count} amount={kpiData['Pending Payment'].amount} icon={IndianRupee} selected={kpiFilter === 'Pending Payment'} onClick={() => { setKpiFilter('Pending Payment'); setStatusFilter('All'); }} />
          <KpiCard label="Rejected" count={kpiData.Rejected.count} amount={kpiData.Rejected.amount} icon={XCircle} selected={kpiFilter === 'Rejected'} onClick={() => { setKpiFilter('Rejected'); setStatusFilter('All'); }} />
          <KpiCard label="Closed" count={kpiData.Closed.count} amount={kpiData.Closed.amount} icon={CheckCircle2} selected={kpiFilter === 'Closed'} onClick={() => { setKpiFilter('Closed'); setStatusFilter('All'); }} />
          <KpiCard label="Correction" count={kpiData.Correction.count} amount={kpiData.Correction.amount} icon={RotateCcw} selected={kpiFilter === 'Correction'} onClick={() => { setKpiFilter('Correction'); setStatusFilter('All'); }} />
          <KpiCard label="All" count={kpiData.All.count} amount={kpiData.All.amount} icon={CreditCard} selected={kpiFilter === 'All'} onClick={() => { setKpiFilter('All'); setStatusFilter('All'); }} />
        </div>
      </div>
      <div className="rounded-3xl border border-slate-200 bg-white p-3 shadow-sm"><div className="mb-3 grid gap-2 md:grid-cols-[1fr_220px]"><label className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-500"><Search className="h-4 w-4" /><input className="min-w-0 flex-1 bg-transparent text-sm font-bold text-slate-800 outline-none placeholder:text-slate-400" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Search dispatch, customer, mobile, branch, document..." /></label><select className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-700 outline-none" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>{['All', ...creditDispatchProgressStatuses].map((status) => <option key={status} value={status}>{status}</option>)}</select></div>
        {approvalMutation.error || paymentMutation.error ? <div className="mb-3 rounded-2xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">{((approvalMutation.error || paymentMutation.error) as Error).message || 'Could not complete action.'}</div> : null}
        {dispatchQuery.isLoading ? <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="h-56 animate-pulse rounded-3xl bg-slate-100" />)}</div> : dispatchQuery.error ? <div className="rounded-3xl border border-red-200 bg-red-50 p-5 text-sm font-bold text-red-700">Could not load Credit Dispatch records.</div> : rows.length === 0 ? <div className="grid place-items-center rounded-3xl border border-dashed border-slate-300 bg-slate-50 px-4 py-12 text-center"><FileSignature className="h-10 w-10 text-blue-500" /><h2 className="mt-3 text-lg font-black text-slate-950">No credit dispatch yet</h2><p className="mt-1 max-w-md text-sm font-semibold text-slate-500">Create the first digitally signed credit dispatch request from branch login.</p>{currentRole === 'branch' ? <Link to="/credit-dispatch/new" className="mt-4"><Button><Plus className="h-4 w-4" />Create Request</Button></Link> : null}</div> : filteredRows.length === 0 ? <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm font-bold text-slate-500">No records match this search/filter.</div> : <><DesktopTable rows={filteredRows} actionProps={actionProps} /><div className="grid gap-3 md:grid-cols-2 xl:hidden">{filteredRows.map((row) => <DispatchCard key={row.id} row={row} {...actionProps} />)}</div></>}
      </div>
      {approvalTarget ? <ApprovalDialog row={approvalTarget.row} action={approvalTarget.action} isBusy={isBusy} onClose={() => setApprovalTarget(null)} onSubmit={(note) => approvalMutation.mutate({ id: approvalTarget.row.id, action: approvalTarget.action, note })} /> : null}
      {paymentTarget ? <PaymentDialog row={paymentTarget} isBusy={isBusy} onClose={() => setPaymentTarget(null)} onSubmit={(input) => paymentMutation.mutate(input)} /> : null}
    </div>
  );
}
