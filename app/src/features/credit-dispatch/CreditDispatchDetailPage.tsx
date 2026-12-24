import { useState } from 'react';
import { useAuth } from '../../auth/useAuth';
import { supabase } from '../../lib/supabase';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquarePlus, Printer, X, FileText, Wallet, Clock3 } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import './CreditDispatchDetailPremium.css';
import { formatMoney } from '../../services/creditDispatch.service';
import { addCreditDispatchComment, formatDateTime, getCreditDispatchDetail } from '../../services/creditDispatchDetail.service';

function Box({ label, value }: { label: string; value: string }) {
  return <div className="cdd-info print:rounded-none print:border print:border-slate-200 print:bg-white print:p-1.5"><p className="cdd-label print:text-[8px] print:leading-3">{label}</p><p className="cdd-value print:mt-0.5 print:text-[10px] print:leading-4">{value || '-'}</p></div>;
}

function SignatureBox({ label, url }: { label: string; url: string | null }) {
  return <div className="cdd-signature print:rounded-none print:p-1.5"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400 print:text-[8px] print:leading-3">{label}</p>{url ? <img src={url} alt={label} className="mt-2 h-14 w-full object-contain print:mt-1 print:h-14" /> : <div className="mt-2 grid h-14 place-items-center rounded-lg bg-slate-50 text-[11px] font-medium text-slate-400 print:mt-1 print:h-14 print:rounded-none print:text-[9px]">Signature not available</div>}</div>;
}

export function CreditDispatchDetailPage() {
  const recordId = new URLSearchParams(window.location.search).get('id') ?? '';
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const crossBranchCommentGrant = useQuery({
    queryKey: ['credit-dispatch-cross-branch-read-grant', profile?.id],
    enabled: profile?.role === 'branch',
    queryFn: async () => {
      const { data, error } = await supabase.rpc('portal_has_cross_branch_read', { p_module: 'credit_dispatch' });
      if (error) throw error;
      return data === true;
    },
  });
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState('');
  const query = useQuery({ queryKey: ['credit-dispatch-detail', recordId], queryFn: () => getCreditDispatchDetail(recordId), enabled: Boolean(recordId) });
  const commentMutation = useMutation({
    mutationFn: () => addCreditDispatchComment(recordId, commentText),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['credit-dispatch-detail', recordId] });
      setCommentText('');
      setCommentError('');
      setCommentOpen(false);
    },
    onError: (error) => setCommentError(error instanceof Error ? error.message : 'Unable to add comment.'),
  });

  function openComment() {
    setCommentError('');
    setCommentOpen(true);
  }

  function closeComment() {
    if (commentMutation.isPending) return;
    setCommentError('');
    setCommentOpen(false);
  }

  function submitComment() {
    if (!commentText.trim()) {
      setCommentError('Enter a comment before saving.');
      return;
    }
    setCommentError('');
    commentMutation.mutate();
  }

  if (!recordId) return <div className="rounded-3xl bg-red-50 p-6 font-bold text-red-700">Missing record id.</div>;
  if (query.isLoading) return <div className="rounded-3xl bg-white p-6 font-bold text-slate-600">Loading...</div>;
  if (query.error || !query.data) return <div className="rounded-3xl bg-red-50 p-6 font-bold text-red-700">Unable to load record.</div>;

  const { dispatch, payments, events, customerSignatureUrl, issuerSignatureUrl } = query.data;
  const sameBranch = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const canComment = Boolean(profile && (profile.role !== 'branch' || sameBranch(dispatch.branch) === sameBranch(profile.branch) || crossBranchCommentGrant.data === true));

  return (
    <div className="cdd-shell w-full space-y-3 pb-12 print:max-w-none print:space-y-0 print:pb-0">
      <style>{'@media print { @page { size: A4; margin: 10mm; } html, body { background: white !important; } }'}</style>
      <section className="cdd-document print:border-none print:p-0 print:shadow-none">
        <div className="cdd-document-header print:pb-2">
          <div className="cdd-document-identity"><div className="cdd-document-icon print:hidden"><FileText size={20}/></div><div><p className="cdd-eyebrow print:text-[9px]">FRONTIER COMMERCIAL VEHICLE PVT. LTD.</p><h1 className="cdd-heading print:text-lg">Credit Dispatch Slip</h1><p className="cdd-document-number">{dispatch.dispatch_no ?? 'Pending No.'}</p></div></div>
          <div className="cdd-toolbar-actions flex items-center gap-2 print:hidden">{canComment ? <Button type="button" variant="secondary" onClick={openComment}><MessageSquarePlus className="h-4 w-4"/>Add Comment</Button> : null}<Button type="button" onClick={() => window.print()}><Printer className="h-4 w-4"/>Print / PDF</Button></div>
        </div>
        <div className="cdd-progress print:hidden" aria-label={`Approval progress: ${dispatch.approval_status}`}>
          {(['Created', 'Manager Approved', 'Pending Accounts Approval', 'Closed'] as const).map((stage, index) => {
            const status = dispatch.approval_status.toLowerCase();
            const current = status.includes('closed') || dispatch.recovery_status?.toLowerCase().includes('closed') ? 3 : status.includes('accounts') ? 2 : status.includes('manager') && status.includes('approved') ? 1 : 0;
            return <div key={stage} className={`cdd-progress-step ${index < current ? 'is-done' : index === current ? 'is-current' : ''}`}><span className="cdd-progress-dot">{index < current ? '✓' : index === current ? '●' : ''}</span><span>{stage}</span></div>;
          })}
        </div>
        <div className="cdd-info-grid grid gap-2 md:grid-cols-5 print:grid-cols-2 print:gap-1.5">
          <Box label="Branch" value={dispatch.branch}/><Box label="Customer" value={dispatch.customer_name}/><Box label="Mobile" value={dispatch.mobile_no}/><Box label="Customer Type" value={dispatch.customer_type}/><Box label="Document" value={`${dispatch.document_type} ${dispatch.document_no || ''}`}/>
          <Box label="Document Date" value={dispatch.document_date}/><Box label="Closure" value={`Within ${dispatch.tentative_closure_days} Days`}/><Box label="Due Date" value={dispatch.due_date}/><Box label="Created At" value={formatDateTime(dispatch.created_at)}/><Box label="Printed At" value={formatDateTime(new Date().toISOString())}/>
        </div>
        <div className="cdd-financial grid grid-cols-3 gap-2 print:gap-1.5"><Box label="Credit Amount" value={formatMoney(dispatch.credit_amount)}/><Box label="Received" value={formatMoney(dispatch.total_received_amount)}/><Box label="Balance" value={formatMoney(dispatch.balance_amount)}/></div>
        {dispatch.remarks ? <div className="cdd-remarks print:mt-2"><p className="cdd-label">Remarks</p><p>{dispatch.remarks}</p></div> : null}
        <div className="cdd-bottom-grid">
          <div className="cdd-bottom-signatures"><h2 className="cdd-section-title">SIGNATURES</h2><div className="cdd-signature-grid grid grid-cols-2 gap-2 print:gap-1.5"><SignatureBox label="Customer Signature" url={customerSignatureUrl}/><SignatureBox label="Issuing Official Signature" url={issuerSignatureUrl}/></div><div className="cdd-approved"><Box label="Approved At" value={dispatch.approved_at ? formatDateTime(dispatch.approved_at) : '-'}/></div></div>
          <div className="cdd-bottom-activity print:hidden"><h2 className="cdd-section-title">PAYMENTS & ACTIVITY</h2><h3 className="cdd-subtitle"><Wallet size={14}/>Payments</h3><div className="cdd-activity-list">{payments.length === 0 ? <p>No payments recorded.</p> : payments.map(payment => <div key={payment.id} className="cdd-activity-item">{payment.received_date} • {payment.payment_mode} • {formatMoney(payment.received_amount)} • {payment.reference_no || '-'}</div>)}</div><h3 className="cdd-subtitle"><Clock3 size={14}/>Activity timeline</h3><div className="cdd-events">{events.length === 0 ? <p>No timeline yet.</p> : events.map(event => <div key={event.id} className={event.event_type === 'Comment' ? 'cdd-comment' : 'cdd-event'}><strong>{event.event_type}</strong> · {formatDateTime(event.created_at)}{event.actor_name ? ` · ${event.actor_name}` : ''}{event.event_note ? <p className="whitespace-pre-wrap">{event.event_note}</p> : null}</div>)}</div></div>
        </div>
      </section>
      {commentOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 print:hidden" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeComment(); }}>
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="credit-dispatch-comment-title">
            <div className="flex items-start justify-between gap-3">
              <div><h2 id="credit-dispatch-comment-title" className="text-base font-bold text-slate-950">Add Comment</h2><p className="mt-1 text-xs text-slate-500">The comment will be saved permanently in this Credit Dispatch timeline.</p></div>
              <button type="button" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50" onClick={closeComment} disabled={commentMutation.isPending} aria-label="Close comment dialog"><X className="h-4 w-4" /></button>
            </div>
            <textarea autoFocus value={commentText} onChange={(event) => { setCommentText(event.target.value); if (commentError) setCommentError(''); }} maxLength={2000} rows={5} placeholder="Enter comment..." className="mt-4 w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
            <div className="mt-1 flex items-center justify-between gap-3"><p className="text-xs font-semibold text-red-600">{commentError}</p><p className="text-[11px] text-slate-400">{commentText.length}/2000</p></div>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={closeComment} disabled={commentMutation.isPending}>Cancel</Button>
              <Button type="button" onClick={submitComment} disabled={commentMutation.isPending || !commentText.trim()}>{commentMutation.isPending ? 'Saving...' : 'Add Comment'}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
