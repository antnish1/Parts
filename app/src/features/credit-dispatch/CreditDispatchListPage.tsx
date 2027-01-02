import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowDownUp, CalendarDays, ChevronLeft, ChevronRight, Check, CheckCircle2, Clock, CreditCard, Download, Eye, FileText, IndianRupee, LayoutGrid, Plus, RotateCcw, Search, Wallet, X, XCircle } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { supabase } from '../../lib/supabase';
import './CreditDispatchCompactPro.css';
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
import { getCreditDispatchProgressStatus, isCreditDispatchOverdue, canRecordCreditDispatchPayment } from '../../services/creditDispatchProgress';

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

type KpiKey = 'Pending Accounts Approval' | 'Pending Manager Approval' | 'Overdue' | 'Pending Payment' | 'Rejected' | 'Closed' | 'Correction' | 'Pending PO Acceptance' | 'All';

function matchesKpi(row: CreditDispatchRecord, key: KpiKey) {
  const status = getCreditDispatchProgressStatus(row);
  if (key === 'All') return true;
  if (key === 'Pending PO Acceptance') return row.customer_type === 'PO' && !row.po_receipt_path;
  if (key === 'Pending Accounts Approval' || key === 'Pending Manager Approval') return row.approval_status === key;
  if (key === 'Overdue') return status === 'Payment Overdue' || status === 'Partial Payment - Overdue';
  if (key === 'Pending Payment') return status === 'Payment Pending' || status === 'Partial Payment';
  if (key === 'Rejected') return status === 'Rejected by Accounts' || status === 'Rejected by Manager';
  if (key === 'Closed') return status === 'Closed';
  return status === 'Correction Requested by Accounts' || status === 'Correction Requested by Manager';
}

function KpiCard({ label, count, amount, icon: Icon, selected, onClick }: { label: KpiKey; count: number; amount: number; icon: typeof CreditCard; selected: boolean; onClick: () => void }) {
 const tone:Record<KpiKey,string> = {'Pending Accounts Approval':'ocean','Pending Manager Approval':'amber','Overdue':'amber','Pending Payment':'teal','Rejected':'coral','Closed':'mint','Correction':'slate','Pending PO Acceptance':'amber','All':'navy'};
 return <button type="button" aria-pressed={selected} aria-label={`${label}: ${count} records, ${formatMoney(amount)} original credit`} title={`${label} · Original credit ${formatMoney(amount)}`}
  onClick={onClick} className={`cd-pro-kpi cd-pro-kpi--${tone[label]} ${selected?'cd-pro-kpi--active':''}`}>
  <Icon className="cd-pro-kpi-icon" size={21} aria-hidden="true"/><span className="cd-pro-kpi-copy"><span className="cd-pro-kpi-heading"><span className="cd-pro-kpi-name">{label}</span><strong className="cd-pro-kpi-count">({count})</strong></span><small className="cd-pro-kpi-amount">{formatMoney(amount)}</small></span>
 </button>;
}

function formatCompactDate(value:string) {
 const parsed = new Date(value.length===10?value+'T12:00:00':value);
 return Number.isNaN(parsed.getTime())?value:new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric'}).format(parsed);
}
function formatEntryDateTime(value: string) {
 const date = new Date(value);
 if (Number.isNaN(date.getTime())) return value;
 const dateText = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(date);
 const timeText = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(date);
 return `${dateText} · ${timeText}`;
}
function dateKeyInIndia(value: string) {
 const date = new Date(value);
 if (Number.isNaN(date.getTime())) return '';
 const parts = new Intl.DateTimeFormat('en-GB', { day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Asia/Kolkata' }).formatToParts(date);
 const part = (type:string) => parts.find(item=>item.type===type)?.value ?? '';
 return `${part('year')}-${part('month')}-${part('day')}`;
}
function DateRangeFilter({from,to,onChange}:{from:string;to:string;onChange:(from:string,to:string)=>void}) {
 const [open,setOpen] = useState(false);
 const [month,setMonth] = useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1));
 const firstDay = new Date(month.getFullYear(),month.getMonth(),1).getDay();
 const days = new Date(month.getFullYear(),month.getMonth()+1,0).getDate();
 const key = (day:number) => `${month.getFullYear()}-${String(month.getMonth()+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
 const display = (value:string) => value ? new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T12:00:00Z')) : 'Select';
 const select = (value:string) => {
   if (!from || to || value<from) onChange(value,'');
   else { onChange(from,value); setOpen(false); }
 };
 return <div className="relative shrink-0">
   <button type="button" className="cd-pro-tool-icon cd-pro-date-range-trigger" aria-label="Filter by created date range" aria-expanded={open} onClick={()=>setOpen(!open)}><CalendarDays size={16}/><span className="whitespace-nowrap text-xs font-semibold">{from ? `${display(from)} – ${to?display(to):'To'}` : 'Date Range'}</span></button>
   {open&&<><button type="button" className="fixed inset-0 z-40 cursor-default" aria-label="Close calendar" onClick={()=>setOpen(false)}/><div role="dialog" aria-label="Select created date range" className="absolute right-0 top-full z-50 mt-2 w-[320px] max-w-[calc(100vw-24px)] rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl">
     <div className="mb-3 flex items-center justify-between"><button type="button" aria-label="Previous month" className="rounded-lg border p-2" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()-1,1))}><ChevronLeft size={16}/></button><div className="text-center"><strong className="text-sm">{new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric'}).format(month)}</strong><p className="text-[10px] text-slate-500">Select start and end date</p></div><button type="button" aria-label="Next month" className="rounded-lg border p-2" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()+1,1))}><ChevronRight size={16}/></button></div>
     <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-500">{['SU','MO','TU','WE','TH','FR','SA'].map(day=><span key={day}>{day}</span>)}</div>
     <div className="mt-2 grid grid-cols-7 gap-1">{Array.from({length:firstDay},(_,i)=><span key={'pad'+i}/>)}{Array.from({length:days},(_,i)=>{const value=key(i+1), selected=value===from||value===to,between=Boolean(from&&to&&value>from&&value<to);return <button key={value} type="button" aria-label={value} aria-pressed={selected} onClick={()=>select(value)} className={`h-9 rounded-lg text-xs font-semibold transition ${selected?'bg-cyan-700 text-white':between?'bg-cyan-50 text-cyan-900':'text-slate-700 hover:bg-slate-100'}`}>{i+1}</button>})}</div>
     <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-[11px]"><div><span className="text-slate-500">From </span><strong>{display(from)}</strong></div><div><span className="text-slate-500">To </span><strong>{display(to)}</strong></div><button type="button" className="rounded-md border px-2 py-1 text-slate-600" onClick={()=>{onChange('','');setOpen(false)}}>Clear</button></div>
   </div></>}
 </div>;
}
function Dialog({ title, description, children, onClose, customHeader }: { title: string; description?: string; children: ReactNode; onClose: () => void; customHeader?: ReactNode }) {
  return (
    <div className="cd-credit-modal-overlay fixed inset-0 z-[80] flex items-end p-3 sm:items-center sm:justify-center" onMouseDown={onClose}>
      <section className="cd-pro-dialog cd-credit-modal w-full max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl sm:max-w-lg sm:p-4" onMouseDown={(event) => event.stopPropagation()}>
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-950">{title}</h2>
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
      <div className="cd-credit-payment-actions mt-4 grid grid-cols-2 gap-2">
        <Button type="button" variant="secondary" onClick={onClose} disabled={isBusy}>Cancel</Button>
        <Button type="button" variant={action === 'Rejected' ? 'danger' : 'primary'} onClick={submit} disabled={isBusy}>{isBusy ? 'Saving...' : actionText}</Button>
      </div>
    </Dialog>
  );
}

function ReviewApprovalDialog({ row, isBusy, onClose, onSubmit }: { row: CreditDispatchRecord; isBusy: boolean; onClose: () => void; onSubmit: (action: CreditDispatchApprovalAction, note: string) => void }) {
  const [action, setAction] = useState<CreditDispatchApprovalAction>('Approved');
  const defaultNote = (value: CreditDispatchApprovalAction) => value === 'Approved' ? `Approved by ${row.approval_status === 'Pending Accounts Approval' ? 'Accounts' : 'Manager'}.` : '';
  const [note, setNote] = useState(defaultNote('Approved'));
  const [error, setError] = useState('');
  const choose = (next: CreditDispatchApprovalAction) => { setAction(next); setNote(defaultNote(next)); setError(''); };
  const submit = () => {
    if (action !== 'Approved' && !note.trim()) { setError(action === 'Rejected' ? 'Rejection reason is required.' : 'Correction note is required.'); return; }
    onSubmit(action, note.trim());
  };
  return <Dialog title="Review Credit Approval" onClose={onClose} customHeader={<div className="cd-credit-review-header-line"><h2>Review Credit Approval</h2><span data-adaptive-ignore className="cd-credit-review-header-badge cd-credit-review-header-branch">{row.branch}</span><span data-adaptive-ignore className="cd-credit-review-header-badge cd-credit-review-header-balance" aria-label={`Balance ${formatMoney(row.balance_amount)}`}>Balance {formatMoney(row.balance_amount)}</span></div>}>
    <div className="cd-credit-review space-y-4 text-slate-900">
      <div className="cd-credit-review-details grid grid-cols-1 gap-0 overflow-hidden rounded-xl border border-sky-200 sm:grid-cols-3">
        {([
          { label: 'Customer', value: row.customer_name },
          { label: 'Branch', value: row.branch },
          { label: 'Document', value: `${row.document_type} ${row.document_no || ''}` },
        ]).map(({ label, value }) => <div key={label} className="min-w-0 border-b border-sky-200 px-3 py-3 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-600">{label}</span>
          <span className="mt-1 block break-words text-xs font-semibold text-slate-950">{value}</span>
        </div>)}
      </div>
      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Approval decision">
        {(['Approved', 'Rejected', 'Correction Required'] as CreditDispatchApprovalAction[]).map(value => {
          const selected = action === value;
          const label = value === 'Approved' ? 'Approve' : value === 'Rejected' ? 'Reject' : 'Correction';
          return <button key={value} type="button" disabled={isBusy} aria-pressed={selected} onClick={() => choose(value)}
            className={`cd-credit-decision cd-credit-decision--${value === 'Approved' ? 'approve' : value === 'Rejected' ? 'reject' : 'correction'} ${selected ? 'is-selected' : ''}`}>{label}</button>;
        })}
      </div>
      <label className="block">
        <span className="mb-2 block text-xs font-bold uppercase tracking-[0.12em] text-slate-800">{action === 'Approved' ? 'Approval Note' : 'Note / Reason'}</span>
        <textarea className="cd-credit-field min-h-24 w-full resize-y rounded-xl px-3 py-3 text-sm outline-none" value={note} onChange={event => { setNote(event.target.value); setError(''); }} placeholder="Enter note" />
      </label>
      {error && <p role="alert" className="text-xs font-medium text-red-400">{error}</p>}
      <div className="cd-credit-review-actions flex flex-wrap items-center justify-end gap-2">
        <button type="button" disabled={isBusy} onClick={onClose} data-adaptive-ignore className="cd-credit-action cd-credit-action--cancel">Cancel</button>
        <button type="button" disabled={isBusy} onClick={submit} data-adaptive-ignore className={`cd-credit-action cd-credit-action--${action === 'Approved' ? 'approve' : action === 'Rejected' ? 'reject' : 'correction'}`}>{isBusy ? 'Saving...' : action === 'Approved' ? 'Approve Request' : action === 'Rejected' ? 'Reject Request' : 'Send for Correction'}</button>
      </div>
    </div>
  </Dialog>;
}

function PaymentDialog({ row, isBusy, onClose, onSubmit }: { row: CreditDispatchRecord; isBusy: boolean; onClose: () => void; onSubmit: (input: CreditDispatchPaymentInput) => void }) {
  const [receivedAmount, setReceivedAmount] = useState('');
  const [receivedDate, setReceivedDate] = useState(today);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [referenceNo, setReferenceNo] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const inputClass = 'cd-credit-field w-full rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none';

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
    <div className="cd-credit-modal-overlay fixed inset-0 z-[80] flex items-end p-3 sm:items-center sm:justify-center" onMouseDown={() => { if (!isBusy) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="cd-received-payment-title" className="cd-pro-dialog cd-credit-modal cd-received-payment-modal w-full max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl sm:p-4" onMouseDown={(event) => event.stopPropagation()}>
        <header className="cd-received-payment-header mb-4 flex flex-wrap items-center gap-2">
          <h2 id="cd-received-payment-title" className="text-base font-bold text-slate-950">Add Received Payment</h2>
          <span className="cd-received-payment-badge cd-received-payment-badge--branch" style={{ color: '#FFFFFF', WebkitTextFillColor: '#FFFFFF' }}>{row.branch || 'Branch'}</span>
          <span className="cd-received-payment-badge cd-received-payment-badge--balance" style={{ color: '#FFFFFF', WebkitTextFillColor: '#FFFFFF' }} aria-label={`Balance ${formatMoney(row.balance_amount)}`}>Balance {formatMoney(row.balance_amount)}</span>
        </header>
      <div className="cd-received-payment-fields grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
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
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">Reference No.</span>
          <input className={inputClass} value={referenceNo} onChange={(event) => setReferenceNo(event.target.value)} placeholder="UTR / Cheque No. / Receipt No." />
        </label>
        <label className="block sm:col-span-2">
          <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">Remarks</span>
          <textarea className={`${inputClass} min-h-24`} value={remarks} onChange={(event) => setRemarks(event.target.value)} placeholder="Optional remarks" />
        </label>
      </div>
      {error ? <p className="mt-3 rounded-2xl bg-red-50 p-3 text-xs font-bold text-red-700">{error}</p> : null}
      <div className="cd-received-payment-actions mt-4 flex flex-wrap justify-end gap-2">
        <Button type="button" className="cd-received-payment-cancel" variant="secondary" onClick={onClose} disabled={isBusy}>Cancel</Button>
        <Button type="button" className="cd-received-payment-save" onClick={submit} disabled={isBusy}>{isBusy ? 'Saving...' : 'Save Payment'}</Button>
      </div>
      </section>
    </div>
  );
}

type ActionProps = { row: CreditDispatchRecord; currentRole: string; canPay: boolean; canCorrect: boolean; currentBranch: string; currentProfileId: string; saloniCrossOfficePayments: boolean; isBusy: boolean; onApproval: (row: CreditDispatchRecord, action: CreditDispatchApprovalAction) => void; onPayment: (row: CreditDispatchRecord) => void; onReviewDetails?: (row: CreditDispatchRecord) => void; compact?: boolean };

function normalizeActionBranch(value: string | null | undefined) {
  return String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function canReviewStage(row: CreditDispatchRecord, role: string) {
  if (role === 'developer' || role === 'director') return row.approval_status === 'Pending Accounts Approval' || row.approval_status === 'Pending Manager Approval';
  if (role === 'accounts') return row.approval_status === 'Pending Accounts Approval';
  if (role === 'manager' || role === 'director') return row.approval_status === 'Pending Manager Approval';
  return false;
}

function RowActions({ row, currentRole, canPay, canCorrect, currentBranch, currentProfileId, saloniCrossOfficePayments, isBusy, onApproval, onPayment, onReviewDetails, compact }: ActionProps) {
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
      {onReviewDetails?<button className="cd-pro-icon-action cd-pro-icon-action--review" type="button" aria-label="Review approval options" title="Review approval options" onClick={()=>onReviewDetails(row)}><CheckCircle2 size={16}/></button>:
      <details className="cd-review-menu cd-pro-review">
        <summary className="cd-pro-icon-action cd-pro-icon-action--review" aria-label="Review approval actions" title="Review approval actions"><CheckCircle2 size={16} aria-hidden="true"/></summary>
        <div className="cd-review-panel">
          <button type="button" className="cd-review-option cd-review-option--approve" disabled={isBusy} onClick={()=>onApproval(row,'Approved')}><Check size={14}/>Approve</button>
          <button type="button" className="cd-review-option cd-review-option--reject" disabled={isBusy} onClick={()=>onApproval(row,'Rejected')}><XCircle size={14}/>Reject</button>
          <button type="button" className="cd-review-option cd-review-option--correct" disabled={isBusy} onClick={()=>onApproval(row,'Correction Required')}><RotateCcw size={14}/>Send for Correction</button>
        </div>
      </details>}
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
    <article className="cd-pro-mobile-card rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="truncate text-sm font-black text-slate-950">{row.dispatch_no ?? 'Pending No.'}{Number(row.comment_count ?? 0) > 0 ? <span className="cd-pro-comment-badge" aria-label={String(row.comment_count)+' comments'} title={String(row.comment_count)+' comments'}>{row.comment_count}</span> : null}</p><p className="mt-1 truncate text-xs font-semibold text-slate-500">{row.branch} • {row.customer_type}</p></div>
        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.08em] ${statusClass(progressStatus)}`}>{progressStatus}</span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
        <div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Customer</p><p className="mt-1 truncate font-bold text-slate-800">{row.customer_id ? <Link to={'/credit-dispatch/customers/ledger?id='+row.customer_id} onClick={event=>event.stopPropagation()} className="text-blue-700 hover:underline">{row.customer_name}</Link> : row.customer_name}</p><p className="text-xs font-semibold text-slate-500">{row.mobile_no}</p></div>
        <div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Document</p><p className="mt-1 truncate font-bold text-slate-800">{row.document_type}</p><p className="text-xs font-semibold text-slate-500">{row.document_no || 'No document no.'}</p></div>
      </div>
      <div className="mt-2 rounded-lg bg-slate-50 p-2"><div className="grid grid-cols-3 gap-2 text-center"><div><p className="text-[10px] font-black uppercase text-slate-400">Credit</p><p className="text-sm font-black text-slate-950">{formatMoney(row.credit_amount)}</p></div><div><p className="text-[10px] font-black uppercase text-slate-400">Received</p><p className="text-sm font-black text-emerald-700">{formatMoney(row.total_received_amount)}</p></div><div><p className="text-[10px] font-black uppercase text-slate-400">Balance</p><p className="text-sm font-black text-red-700">{formatMoney(row.balance_amount)}</p></div></div></div>
      <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-2"><div className="flex items-center gap-2 text-xs font-bold text-slate-500">{isOverdue ? <AlertTriangle className="h-4 w-4 text-red-500" /> : <Clock className="h-4 w-4 text-blue-500" />}Due {row.due_date}</div><span className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.08em] ${statusClass(progressStatus)}`}>{progressStatus}</span></div>
      {row.rejection_reason ? <p className="mt-3 rounded-2xl bg-red-50 p-3 text-xs font-bold text-red-700">Rejected: {row.rejection_reason}</p> : null}
      {row.correction_note ? <p className="mt-3 rounded-2xl bg-orange-50 p-3 text-xs font-bold text-orange-700">Correction: {row.correction_note}</p> : null}
      <div className="mt-2 border-t border-slate-100 pt-2"><RowActions {...props} /></div>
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
function DesktopTable({ rows, actionProps, density, creatorNames }: { rows: CreditDispatchRecord[]; actionProps: Omit<ActionProps, 'row'>; density:'compact'|'comfortable'; creatorNames:Record<string,string> }) {
 const navigate = useNavigate();
 return <div className="cd-pro-table-viewport hidden xl:block" data-density={density}>
  <table className="cd-pro-table">
   <thead><tr><th>Date &amp; Time</th><th>Entered By</th><th>Customer</th><th>Document</th><th className="cd-pro-num">Credit</th><th className="cd-pro-num">Balance</th><th>Due</th><th>Priority</th><th>Status</th><th className="cd-pro-action-head">Actions</th></tr></thead>
   <tbody>{rows.map(row=>{
    const due=getDueInDays(row),status=getCreditDispatchProgressStatus(row);
    return <tr key={row.id} className="cursor-pointer hover:bg-cyan-50/60" tabIndex={0} aria-label={`Open credit dispatch ${row.dispatch_no ?? row.customer_name}`} onClick={() => navigate(`/credit-dispatch/view?id=${encodeURIComponent(row.id)}`)} onKeyDown={event => { if (event.target !== event.currentTarget) return; if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); navigate(`/credit-dispatch/view?id=${encodeURIComponent(row.id)}`); } }}>
      <td><div className="cd-pro-cell-primary">{formatCompactDate(row.created_at)}</div><div className="cd-pro-cell-muted">{formatCreatedAt(row.created_at).time}</div></td><td><div className="cd-pro-cell-primary cd-pro-ellipsis" title={creatorNames[row.created_by ?? ''] ?? 'Unknown user'}>{creatorNames[row.created_by ?? ''] ?? 'Unknown user'}</div><div className="cd-pro-cell-muted cd-pro-ellipsis" title={row.branch}>{row.branch}</div></td>
      <td><div className="cd-pro-cell-primary cd-pro-ellipsis" title={row.customer_name}>{row.customer_id?<Link className="cd-pro-link" to={'/credit-dispatch/customers/ledger?id='+row.customer_id} onClick={event=>event.stopPropagation()}>{row.customer_name}</Link>:row.customer_name}</div><div className="cd-pro-cell-muted cd-pro-ellipsis">{row.mobile_no} · {row.customer_type}</div></td>
      <td><div className="cd-pro-cell-primary">{row.document_type}</div><div className="cd-pro-cell-muted">{row.document_no||'—'}</div></td>
      <td className="cd-pro-num"><span className="cd-money-water-pill">{formatMoney(row.credit_amount)}</span></td><td className="cd-pro-num cd-pro-balance"><span className="cd-money-water-pill">{formatMoney(row.balance_amount)}</span></td>
      
      <td className="cd-pro-date">{formatCompactDate(row.due_date)}</td>
      <td><span className={`cd-pro-priority ${due.tone}`}>{due.label}</span></td>
      <td><span className={`cd-status cd-pro-status ${statusClass(status)}`} title={status}>{status}</span></td>
      <td onClick={event=>event.stopPropagation()}><div className="cd-pro-row-actions"><RowActions row={row} {...actionProps} onReviewDetails={actionProps.onReviewDetails} compact/></div></td>
    </tr>;
   })}</tbody>
  </table>
 </div>;
}

export function CreditDispatchListPage() {
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const [searchText, setSearchText] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [selectedExportType, setSelectedExportType] = useState<'All' | 'Retailer' | 'Customer' | 'PO'>('All');
  const [kpiFilter, setKpiFilter] = useState<KpiKey>(profile?.role === 'accounts' ? 'Pending Accounts Approval' : profile?.role === 'manager' ? 'Pending Manager Approval' : 'Pending Accounts Approval');
  useEffect(() => { if (profile?.role === 'accounts') setKpiFilter('Pending Accounts Approval'); else if (profile?.role === 'manager') setKpiFilter('Pending Manager Approval'); }, [profile?.role]);
  const [approvalTarget, setApprovalTarget] = useState<{ row: CreditDispatchRecord; action: CreditDispatchApprovalAction } | null>(null);
  const [reviewTarget, setReviewTarget] = useState<CreditDispatchRecord | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<CreditDispatchRecord | null>(null);
  const [density] = useState<'compact'|'comfortable'>('compact');
  const [dateFrom,setDateFrom] = useState('');
  const [dateTo,setDateTo] = useState('');
  const creatorNamesQuery = useQuery({ queryKey: ['credit-dispatch-creator-names'], queryFn: async () => {
    const { data, error } = await supabase.from('portal_profiles').select('id, auth_user_id, full_name');
    if (error) throw error;
    const names: Record<string,string> = {};
    for (const user of data ?? []) {
      if (!user.full_name) continue;
      if (user.id) names[user.id] = user.full_name;
      if (user.auth_user_id) names[user.auth_user_id] = user.full_name;
    }
    return names;
  }, staleTime: 300000 });
  const [sortBy,setSortBy] = useState<SortKey>('newest');
  const [branchFilter,setBranchFilter] = useState('');
  const [quickView,setQuickView] = useState<CreditDispatchRecord|null>(null);
  const [page, setPage] = useState(1);
  const pageSize = useFullscreenPageSize(15);

  const dispatchQuery = useQuery({ queryKey: ['credit-dispatches'], queryFn: getCreditDispatches, refetchInterval: 30000 });
  const approvalMutation = useMutation({ mutationFn: (input: { id: string; action: CreditDispatchApprovalAction; note: string }) => updateCreditDispatchApproval(input.id, input.action, input.note, profile?.id), onSuccess: async () => { setApprovalTarget(null);setReviewTarget(null);setQuickView(null); await queryClient.invalidateQueries({ queryKey: ['credit-dispatches'] }); } });
  const paymentMutation = useMutation({ mutationFn: (input: CreditDispatchPaymentInput) => addCreditDispatchPayment(input), onSuccess: async () => { setPaymentTarget(null); await queryClient.invalidateQueries({ queryKey: ['credit-dispatches'] }); } });

  const rows = dispatchQuery.data ?? [];
  const kpiData = useMemo(() => {
    const keys: KpiKey[] = ['Pending Accounts Approval', 'Pending Manager Approval', 'Overdue', 'Pending Payment', 'Rejected', 'Closed', 'Correction', 'Pending PO Acceptance', 'All'];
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
  useEffect(() => { if (approvalMutation.isSuccess || paymentMutation.isSuccess) { setQuickView(null); void Promise.all([queryClient.invalidateQueries({queryKey:['credit-customers']}),queryClient.invalidateQueries({queryKey:['credit-customer-ledger']}),queryClient.invalidateQueries({queryKey:['credit-aging']})]); } }, [approvalMutation.isSuccess,paymentMutation.isSuccess,queryClient]);

  const branchOptions = useMemo(()=>[...new Set(rows.map(row=>row.branch).filter(Boolean))].sort(),[rows]);
  const filteredRows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const matching = rows.filter(row => {
      const progressStatus = getCreditDispatchProgressStatus(row);
      const matchesKpiFilter = matchesKpi(row, kpiFilter);
      const matchesBranch = !branchFilter || row.branch === branchFilter;
      const createdDate = dateKeyInIndia(row.created_at);
      const matchesDate = (!dateFrom || createdDate >= dateFrom) && (!dateTo || createdDate <= dateTo);
      const matchesSearch = !q || [row.dispatch_no,row.branch,row.customer_name,row.customer_type,row.mobile_no,row.document_type,row.document_no,progressStatus,row.credit_amount,row.balance_amount].some(value=>String(value??'').toLowerCase().includes(q));
      return matchesKpiFilter&&matchesBranch&&matchesSearch&&matchesDate;
    });
    return [...matching].sort((a,b)=>sortBy==='balance' ? Number(b.balance_amount)-Number(a.balance_amount) :
      sortBy==='due' ? a.due_date.localeCompare(b.due_date) : new Date(b.created_at).getTime()-new Date(a.created_at).getTime());
  }, [kpiFilter,rows,searchText,branchFilter,sortBy,dateFrom,dateTo]);

  const exportCredits = (type: 'All' | 'Retailer' | 'Customer' | 'PO') => {
    setExportOpen(false);
    setSelectedExportType(type);
    const selected = filteredRows.filter(row => type === 'All' || row.customer_type.toLowerCase() === type.toLowerCase());
    if (!selected.length) return;
    const headings = ['Date & Time','Entered By','Branch','Customer','Customer Type','Mobile','Document Type','Document No','Credit','Balance','Due Date','Priority','Status'];
    const escapeCsv = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const data = selected.map(row => [
      row.created_at, creatorNamesQuery.data?.[row.created_by ?? ''] ?? '', row.branch, row.customer_name,
      row.customer_type === 'PO' ? 'PO/MAJOR ACCOUNT' : row.customer_type, row.mobile_no,
      row.document_type, row.document_no, row.credit_amount, row.balance_amount, row.due_date,
      isCreditDispatchOverdue(getCreditDispatchProgressStatus(row)) ? 'Overdue' : 'Normal', getCreditDispatchProgressStatus(row),
    ]);
    const csv = '\uFEFF' + [headings, ...data].map(values => values.map(escapeCsv).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `credit-dispatch-${type === 'PO' ? 'po-major-account' : type.toLowerCase()}-${today}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  useEffect(() => { setPage(1); }, [searchText, kpiFilter, branchFilter, sortBy, dateFrom, dateTo]);
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = useMemo(() => filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize), [filteredRows, currentPage, pageSize]);
  const startRecord = filteredRows.length ? (currentPage - 1) * pageSize + 1 : 0;
  const endRecord = Math.min(currentPage * pageSize, filteredRows.length);

  const actionProps = { currentRole, canPay, canCorrect, saloniCrossOfficePayments, currentBranch: profile?.branch ?? '', currentProfileId: profile?.isActive === true ? profile.id : '', isBusy, onApproval: (row: CreditDispatchRecord, action: CreditDispatchApprovalAction) => setApprovalTarget({ row, action }), onPayment: (row: CreditDispatchRecord) => setPaymentTarget(row), onReviewDetails: (row: CreditDispatchRecord) => setReviewTarget(row) };

  return (
    <div data-cd-theme="tracker" className="cd-shell cd-tracker cd-pro w-full max-w-none pb-16 xl:pb-0">
      <header className="cd-pro-hero">
        <div className="cd-pro-hero-title"><div className="cd-pro-mark"><CreditCard size={19}/></div>
          <div><h1>Credit Dispatch</h1></div>
          <label className="cd-pro-search"><Search size={16} aria-hidden="true"/><input aria-label="Search credit dispatches" value={searchText} onChange={event=>setSearchText(event.target.value)} placeholder="Find customer"/>{searchText&&<button type="button" aria-label="Clear search" onClick={()=>setSearchText('')}><X size={14}/></button>}</label>
        </div>
        <div className="cd-pro-hero-right">
        <div className="cd-pro-header-filters"><div className="relative">
          <button type="button" aria-expanded={exportOpen} aria-haspopup="menu" onClick={() => setExportOpen(value => !value)} className="cd-export-glossy-trigger inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-bold">
            <Download size={16} aria-hidden="true" /><span className="cd-export-glossy-label" style={{ color: "#fff", WebkitTextFillColor: "#fff" }}>Export</span><ChevronRight className={`cd-export-chevron ${exportOpen ? 'is-open' : ''}`} size={14} aria-hidden="true" />
          </button>
          {exportOpen && <><button type="button" className="fixed inset-0 z-40 cursor-default" aria-label="Close export menu" onClick={() => setExportOpen(false)}/><div role="menu" aria-label="Export Credit Dispatch" className="cd-export-glossy-menu absolute right-0 top-full z-50 mt-2 min-w-[224px] rounded-xl p-1.5">
            {([['All','All'],['Retailer','Retailer'],['Customer','Customer'],['PO','PO/MAJOR ACCOUNT']] as const).map(([value,label]) => <button type="button" role="menuitemradio" aria-checked={selectedExportType === value} key={value} disabled={!filteredRows.some(row => value === 'All' || row.customer_type.toLowerCase() === value.toLowerCase())} onClick={() => exportCredits(value)} className={`cd-export-glossy-option flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold ${selectedExportType === value ? 'is-selected' : ''}`}><Download size={15} aria-hidden="true"/><span className="flex-1">{label}</span>{selectedExportType === value && <Check size={15} aria-hidden="true"/>}</button>)}
          </div></>}
        </div><DateRangeFilter from={dateFrom} to={dateTo} onChange={(from,to)=>{setDateFrom(from);setDateTo(to)}}/>
          <label className="cd-pro-filter-select cd-pro-sort"><ArrowDownUp size={15}/><span className="sr-only">Sort credits</span><select aria-label="Sort credits" value={sortBy} onChange={event=>setSortBy(event.target.value as SortKey)}><option value="newest">Newest</option><option value="due">Due first</option><option value="balance">Highest balance</option></select></label>

        {(searchText||branchFilter||sortBy!=='newest'||dateFrom||dateTo)&&<button className="cd-pro-reset" type="button" onClick={()=>{setSearchText('');setBranchFilter('');setSortBy('newest');setDateFrom('');setDateTo('');}} title="Clear search and filters">Clear</button>}</div>
        <div className="cd-pro-top-actions">
          <Link to="/credit-dispatch/customers" className="cd-pro-top-link" title="Customer Credit Ledger" aria-label="Customer Credit Ledger"><LayoutGrid size={17}/><span>Customer Ledger</span></Link>
          <Link to="/credit-dispatch/customers/aging" className="cd-pro-top-link" title="Aging Report" aria-label="Aging Report"><Clock size={17}/><span>Aging</span></Link>
          {currentRole==='branch'&&<Link to="/credit-dispatch/new" className="cd-pro-top-new"><Plus size={16}/><span>New Credit</span></Link>}
        </div>
        </div>
      </header>
      <section className="cd-pro-workspace" aria-label="Credit dispatch records">
       <div className="cd-pro-toolbar cd-pro-single-row">
      <nav className="cd-pro-kpi-scroll" aria-label="Filter credit dispatches by status">
        <div className="cd-pro-kpi-track">
          <KpiCard label="Pending Accounts Approval" count={kpiData['Pending Accounts Approval'].count} amount={kpiData['Pending Accounts Approval'].amount} icon={Clock} selected={kpiFilter==='Pending Accounts Approval'} onClick={()=>{setKpiFilter('Pending Accounts Approval');}}/>
          <KpiCard label="Pending Manager Approval" count={kpiData['Pending Manager Approval'].count} amount={kpiData['Pending Manager Approval'].amount} icon={Check} selected={kpiFilter==='Pending Manager Approval'} onClick={()=>{setKpiFilter('Pending Manager Approval');}}/>
          <KpiCard label="Overdue" count={kpiData.Overdue.count} amount={kpiData.Overdue.amount} icon={AlertTriangle} selected={kpiFilter==='Overdue'} onClick={()=>{setKpiFilter('Overdue');}}/>
          <KpiCard label="Pending Payment" count={kpiData['Pending Payment'].count} amount={kpiData['Pending Payment'].amount} icon={IndianRupee} selected={kpiFilter==='Pending Payment'} onClick={()=>{setKpiFilter('Pending Payment');}}/>
          <KpiCard label="Rejected" count={kpiData.Rejected.count} amount={kpiData.Rejected.amount} icon={XCircle} selected={kpiFilter==='Rejected'} onClick={()=>{setKpiFilter('Rejected');}}/>
          <KpiCard label="Closed" count={kpiData.Closed.count} amount={kpiData.Closed.amount} icon={CheckCircle2} selected={kpiFilter==='Closed'} onClick={()=>{setKpiFilter('Closed');}}/>
          <KpiCard label="Correction" count={kpiData.Correction.count} amount={kpiData.Correction.amount} icon={RotateCcw} selected={kpiFilter==='Correction'} onClick={()=>{setKpiFilter('Correction');}}/>
          <KpiCard label="Pending PO Acceptance" count={kpiData['Pending PO Acceptance'].count} amount={kpiData['Pending PO Acceptance'].amount} icon={FileText} selected={kpiFilter==='Pending PO Acceptance'} onClick={()=>{setKpiFilter('Pending PO Acceptance');}}/>
          <KpiCard label="All" count={kpiData.All.count} amount={kpiData.All.amount} icon={CreditCard} selected={kpiFilter==='All'} onClick={()=>{setKpiFilter('All');}}/>
        </div>
      </nav>
      <div className="cd-pro-tab-filters"><label className="cd-pro-filter-select cd-pro-branch"><span className="sr-only">Branch</span><select aria-label="Filter by branch" value={branchFilter} onChange={event=>setBranchFilter(event.target.value)}><option value="">All branches</option>{branchOptions.map(branch=><option key={branch} value={branch}>{branch.replace(/_/g,' ')}</option>)}</select></label>
        </div>
       </div>
       {approvalMutation.error||paymentMutation.error?<div className="cd-pro-error" role="alert">{((approvalMutation.error||paymentMutation.error) as Error).message||'Could not complete action.'}</div>:null}
       {dispatchQuery.isLoading?<div className="cd-pro-loading" role="status">Loading credits…</div>:
        dispatchQuery.error?<div className="cd-pro-error" role="alert">Could not load Credit Dispatch records.</div>:
        rows.length===0?<div className="cd-pro-empty"><img className="cd-pro-empty-artwork" src="/Glossy%20Clipboard%20with%20Megaphone%20and%20Checkmark.png" alt="" aria-hidden="true" loading="lazy" /><span>No credit dispatch records yet.</span> {currentRole==='branch'&&<Link to="/credit-dispatch/new">Create a credit request</Link>}</div>:
        filteredRows.length===0?<div className="cd-pro-empty"><img className="cd-pro-empty-artwork" src="/Glossy%20Clipboard%20with%20Megaphone%20and%20Checkmark.png" alt="" aria-hidden="true" loading="lazy" /><span>No matching credit records.</span> <button type="button" onClick={()=>{setSearchText('');setBranchFilter('');setKpiFilter('All');setDateFrom('');setDateTo('');}}>Show all</button></div>:
        <><DesktopTable rows={pageRows} actionProps={actionProps} density={density} creatorNames={creatorNamesQuery.data ?? {}} />
         <div className="cd-pro-mobile-list grid gap-2 md:grid-cols-2 xl:hidden">{pageRows.map(row=><DispatchCard key={row.id} row={row} {...actionProps}/>)}</div>
         <nav aria-label="Credit dispatch pagination" className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-1.5 text-[11px] text-slate-600">
           <span aria-live="polite">Showing {startRecord}–{endRecord} of {filteredRows.length}</span>
           <div className="flex items-center gap-3">
             <button type="button" className="min-h-7 rounded-md border border-slate-300 bg-white px-2 py-1 leading-none text-slate-700 disabled:cursor-not-allowed disabled:opacity-40" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
             <span className="whitespace-nowrap tabular-nums">{currentPage} / {totalPages}</span>
             <button type="button" className="min-h-7 rounded-md border border-slate-300 bg-white px-2 py-1 leading-none text-slate-700 disabled:cursor-not-allowed disabled:opacity-40" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)}>Next</button>
           </div>
         </nav></>}
      </section>
      {quickView&&<div className="cd-pro-drawer-layer" onMouseDown={()=>setQuickView(null)} role="presentation">
        <aside className="cd-pro-drawer" role="dialog" aria-modal="true" aria-label="Credit quick view" onMouseDown={event=>event.stopPropagation()}>
         <div className="cd-pro-drawer-head"><div><p>Credit Dispatch / Quick View</p><h2>{quickView.dispatch_no||'Credit request'}</h2></div><button type="button" title="Close quick view" aria-label="Close quick view" onClick={()=>setQuickView(null)}><X size={18}/></button></div>
         <div className="cd-pro-drawer-content">
          <h3>{quickView.customer_name}</h3><p>{quickView.mobile_no||'No mobile'} · {quickView.branch.replace(/_/g,' ')}</p>
          <div className="cd-pro-drawer-finance"><div><span>Original credit</span><strong>{formatMoney(quickView.credit_amount)}</strong></div><div><span>Received</span><strong>{formatMoney(quickView.total_received_amount)}</strong></div><div><span>Outstanding balance</span><strong>{formatMoney(quickView.balance_amount)}</strong></div></div>
          <dl><div><dt>Approval / payment state</dt><dd>{getCreditDispatchProgressStatus(quickView)}</dd></div><div><dt>Document</dt><dd>{quickView.document_type} {quickView.document_no||''}</dd></div><div><dt>Created</dt><dd>{formatCompactDate(quickView.created_at)}</dd></div><div><dt>Due date</dt><dd>{formatCompactDate(quickView.due_date)} · {getDueInDays(quickView).label}</dd></div></dl>
          <div className="cd-pro-drawer-links"><Link to={`/credit-dispatch/view?id=${encodeURIComponent(quickView.id)}`}>Open full details <Eye size={15}/></Link>{quickView.customer_id&&<Link to={'/credit-dispatch/customers/ledger?id='+quickView.customer_id}>Customer ledger <LayoutGrid size={15}/></Link>}</div>
         </div>
         <div className="cd-pro-drawer-footer"><RowActions row={quickView} {...actionProps} compact/></div>
        </aside>
      </div>}
      {reviewTarget ? <ReviewApprovalDialog row={reviewTarget} isBusy={isBusy} onClose={() => setReviewTarget(null)} onSubmit={(action, note) => approvalMutation.mutate({ id: reviewTarget.id, action, note })} /> : null}
      {approvalTarget ? <ApprovalDialog row={approvalTarget.row} action={approvalTarget.action} isBusy={isBusy} onClose={() => setApprovalTarget(null)} onSubmit={(note) => approvalMutation.mutate({ id: approvalTarget.row.id, action: approvalTarget.action, note })} /> : null}
      {paymentTarget ? <PaymentDialog row={paymentTarget} isBusy={isBusy} onClose={() => setPaymentTarget(null)} onSubmit={(input) => paymentMutation.mutate(input)} /> : null}
    </div>
  );
}
