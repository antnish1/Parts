import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import { TablePagination } from '../../components/tables/TablePagination';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowUpRight, Building2, Download, FileText, ChevronDown, Filter, Layers, ReceiptText, Search } from 'lucide-react';
import './CreditCustomerLedgerPremium.css';
import { useAuth } from '../../auth/useAuth';
import { Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { formatMoney, deriveCreditDispatchRecoveryStatus, type CreditDispatchRecord } from '../../services/creditDispatch.service';
import { getCreditCustomerLedger, searchCreditCustomers, mergeCreditCustomers } from '../../services/creditCustomer.service';

const statusOf = (row: CreditDispatchRecord) => row.approval_status === 'Approved' ? deriveCreditDispatchRecoveryStatus(row) : row.approval_status;
const included = (row: CreditDispatchRecord) => row.approval_status !== 'Draft' && !row.approval_status.startsWith('Rejected');
const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function Stat({label,value,accent='neutral'}:{label:string;value:string;accent?:string}) {return <div className={'clp-stat clp-stat--'+accent}><span>{label}</span><strong>{value}</strong></div>}
const dateLabel=(v:string)=>{const d=new Date(v+'T12:00:00');return Number.isNaN(d.getTime())?v:new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric'}).format(d)};
export function CreditCustomerLedgerPage() {
  const fullscreenPageSize = useFullscreenPageSize(15);
 const customerId = new URLSearchParams(window.location.search).get('id') ?? '';
 const {role}=useAuth();
 const canMerge=['admin','manager','developer'].includes(role??'');
 const [mergeOpen,setMergeOpen]=useState(false);
 const [mergeSearch,setMergeSearch]=useState('');
 const [targetId,setTargetId]=useState('');
 const [confirmed,setConfirmed]=useState(false);
 const [verificationReason,setVerificationReason]=useState('');
 const ledgerSummaryQuery=useQuery({queryKey:['credit-customer-ledger',customerId],queryFn:()=>getCreditCustomerLedger(customerId),enabled:!!customerId,refetchOnMount:'always'});
 const candidates=useQuery({queryKey:['ledger-merge-search',mergeSearch],queryFn:()=>searchCreditCustomers(mergeSearch),enabled:canMerge&&mergeOpen&&mergeSearch.trim().length>=2});
 const targets=(candidates.data??[]).filter(row=>row.customer_id!==customerId&&row.is_active!==false);
 const target=targets.find(row=>row.customer_id===targetId);
 const summaryNameForMerge=ledgerSummaryQuery.data?.summary.customer_name??'';
 const namesDiffer=Boolean(target&&summaryNameForMerge&&target.customer_name.trim().toUpperCase().replace(/[^A-Z0-9]/g,'')!==summaryNameForMerge.trim().toUpperCase().replace(/[^A-Z0-9]/g,''));
 const merge=useMutation({mutationFn:async()=>{if(!canMerge||!target||!confirmed)throw new Error('Select and confirm the target customer.');if(namesDiffer&&verificationReason.trim().length<15)throw new Error('Enter a verification reason of at least 15 characters.');await mergeCreditCustomers(customerId,target.customer_id,verificationReason);return target.customer_id;},onSuccess:id=>{window.location.assign('/credit-dispatch/customers/ledger?id='+encodeURIComponent(id));}});
 const [tab,setTab]=useState('Credit Dispatch History');
 const [filter,setFilter]=useState('All');
 const [office,setOffice]=useState('All');
 const [search,setSearch]=useState('');
 const [page,setPage]=useState(1);
 useEffect(()=>{setPage(1);},[search,filter,office,tab]);
 const query=ledgerSummaryQuery;
 if(!customerId)return <p>Missing customer ID.</p>;
 if(query.isLoading)return <p>Loading customer ledger...</p>;
 if(query.error||!query.data)return <p className="text-red-700">Unable to load customer ledger.</p>;
 const {summary,ledger,dispatches}=query.data;
 const offices=[...new Set(dispatches.map(row=>row.branch))].sort();
 const scoped=dispatches.filter(row=>row.approval_status!=='Draft'&&(office==='All'||row.branch===office));
 const filtered=scoped.filter(row=>filter==='All'||(filter==='Pending Approval'&&row.approval_status.startsWith('Pending'))||(filter==='Outstanding'&&included(row)&&Number(row.balance_amount)>0)||(filter==='Overdue'&&included(row)&&Number(row.balance_amount)>0&&row.due_date<today())||(filter==='Rejected'&&row.approval_status.startsWith('Rejected'))||(filter==='Correction'&&row.approval_status.startsWith('Correction'))||(filter==='Payment Pending'&&statusOf(row)==='Pending Payment')||statusOf(row)===filter);
 const searched=filtered.filter(row=>!search.trim()||[row.dispatch_no,row.document_no,row.document_type,row.branch,statusOf(row)].some(value=>String(value??'').toLowerCase().includes(search.trim().toLowerCase())));
 const sum=(rows:CreditDispatchRecord[],field:'credit_amount'|'total_received_amount'|'balance_amount')=>rows.reduce((n,r)=>n+Number(r[field]??0),0);
 const eligible=scoped.filter(included);
 const transactions=ledger.filter(row=>office==='All'||row.branch===office).reduce<Array<typeof ledger[number]>>((acc,row)=>{acc.push({...row,balance:(acc[acc.length-1]?.balance??0)+Number(row.debit)-Number(row.credit)});return acc},[]);
 const totalRows=tab==='Credit Dispatch History'?searched.length:transactions.length;
 const currentPage=Math.min(page,Math.max(1,Math.ceil(totalRows/fullscreenPageSize)));
 const creditPageRows=searched.slice((currentPage-1)*fullscreenPageSize,currentPage*fullscreenPageSize);
 const transactionPageRows=transactions.slice((currentPage-1)*fullscreenPageSize,currentPage*fullscreenPageSize);
 const exportLedger=()=>{const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(filtered.map(row=>({Dispatch:row.dispatch_no,Office:row.branch,Document:row.document_no,Issued:row.document_date,Due:row.due_date,Credit:row.credit_amount,Received:row.total_received_amount,Balance:row.balance_amount,Approval:row.approval_status,Status:statusOf(row)}))),'Credits');XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(transactions),'Transactions');XLSX.writeFile(book,'customer-ledger.xlsx')};
 return <div data-cd-theme="ledger" className="cd-shell clp-shell">
 <header className="clp-hero">
  <div className="clp-identity"><div className="clp-identity-copy"><div className="clp-identity-line"><h1 title={summary.customer_name}>{summary.customer_name}</h1><p className="clp-identity-meta">{summary.mobile_no||'No mobile'} <span>•</span> {summary.customer_type} <span>•</span> {offices.length} {offices.length===1?'office':'offices'}</p></div></div></div>
  <div className="clp-hero-actions"><details className="clp-office clp-office-menu" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }} onKeyDown={(event) => { if (event.key === 'Escape') { event.currentTarget.open = false; event.preventDefault(); } }}>
    <summary aria-label="Office" className="clp-office-trigger"><Building2 size={15}/><span>{office === 'All' ? 'All Offices' : office.replace(/_/g, ' ')}</span><ChevronDown aria-hidden="true" size={13} className="clp-office-chevron"/></summary>
    <div className="clp-office-options" role="group" aria-label="Choose office">
      {['All', ...offices].map(x => <button type="button" key={x} aria-current={office === x ? 'true' : undefined} onClick={(event) => { setOffice(x); event.currentTarget.closest('details')?.removeAttribute('open'); }}>{x === 'All' ? 'All Offices' : x.replace(/_/g, ' ')}</button>)}
    </div>
  </details>{canMerge&&<button className="clp-export" style={{background:'#1769b5',color:'#fff'}} type="button" onClick={()=>{merge.reset();setMergeSearch('');setTargetId('');setConfirmed(false);setVerificationReason('');setMergeOpen(true);}}>Merge Customer</button>}<button className="clp-export clp-export-ledger" type="button" onClick={exportLedger}><Download size={15}/>Export Excel</button><Link className="clp-back clp-back-text" to="/credit-dispatch/customers" aria-label="Back to customers">Back</Link></div>
 </header>
 {canMerge&&mergeOpen&&createPortal(<div className="fixed inset-0 flex items-center justify-center p-4" style={{backgroundColor:"rgba(15,23,42,0.45)",zIndex:10000}}><section role="dialog" aria-modal="true" aria-labelledby="ledger-merge-title" className="w-full max-w-md max-h-[90vh] overflow-auto rounded-xl bg-white p-4 text-slate-900 shadow-xl" style={{backgroundColor:"#fff",boxShadow:"0 20px 60px rgba(15,23,42,0.25)"}}><h2 id="ledger-merge-title" className="text-base font-bold">Merge Customer</h2><p className="mt-2 text-xs">Current customer: <strong>{summary.customer_name}</strong> · {summary.mobile_no}</p><label className="mt-3 block text-xs font-semibold">Search customer<input autoFocus disabled={merge.isPending} className="mt-1 w-full rounded-md border border-slate-300 bg-white p-2 text-sm text-slate-900" value={mergeSearch} onChange={e=>{setMergeSearch(e.target.value);setTargetId('');setConfirmed(false);}} placeholder="Customer name or mobile number"/></label><label className="mt-3 block text-xs font-semibold">Merge into<select disabled={merge.isPending||candidates.isFetching} className="mt-1 w-full rounded-md border border-slate-300 bg-white p-2 text-sm text-slate-900" value={targetId} onChange={e=>{setTargetId(e.target.value);setConfirmed(false);}}><option value="">{candidates.isFetching?'Searching…':'Select customer'}</option>{targets.map(row=><option key={row.customer_id} value={row.customer_id}>{row.customer_name} · {row.mobile_no}</option>)}</select></label>{candidates.isError&&<p role="alert" className="mt-2 text-xs text-red-700">Customer search failed. Please retry.</p>}{target&&<div className="mt-3 rounded-lg border border-slate-300 p-3 text-xs"><p className="font-bold">Combined ledger preview</p><p className="mt-2">Source: {summary.customer_name} · {summary.total_dispatches} dispatches · {formatMoney(summary.outstanding)} outstanding</p><p className="mt-1">Target: {target.customer_name} · {target.total_dispatches} dispatches · {formatMoney(target.outstanding)} outstanding</p><p className="mt-2 font-bold">After merge: {Number(summary.total_dispatches)+Number(target.total_dispatches)} dispatches · {formatMoney(Number(summary.outstanding)+Number(target.outstanding))} outstanding</p><p className="mt-1">Both customers' payment and transaction histories remain linked to their original dispatches and appear together in the target ledger.</p></div>}{target&&namesDiffer&&<label className="mt-3 block text-xs font-semibold">Identity verification reason (required)<textarea rows={3} className="mt-1 w-full rounded-md border border-slate-300 bg-white p-2 text-sm text-slate-900" placeholder="Example: Both profiles represent the same business" value={verificationReason} onChange={e=>{setVerificationReason(e.target.value);setConfirmed(false);}} /></label>}{target&&namesDiffer&&<p className="mt-1 text-xs" style={{color:verificationReason.trim().length>=15?"#22c55e":"#fbbf24"}}>{verificationReason.trim().length}/15 characters minimum {verificationReason.trim().length<15?"· Enter a more descriptive verification reason":"· Requirement met"}</p>}<label className="mt-3 flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} disabled={!target||merge.isPending} onChange={e=>setConfirmed(e.target.checked)}/>I confirm all credit dispatches and associated payments will move to the selected customer, across all offices. The current profile will be deactivated.</label>{merge.isError&&<p role="alert" className="mt-2 text-xs text-red-700">{(merge.error as Error).message||'Merge failed.'}</p>}<div className="mt-4 flex justify-end gap-2"><button type="button" disabled={merge.isPending} className="rounded-md border border-slate-300 px-3 py-2 text-xs" onClick={()=>setMergeOpen(false)}>Cancel</button><button type="button" disabled={!target||!confirmed||(namesDiffer&&verificationReason.trim().length<15)||merge.isPending||candidates.isFetching} className="rounded-md px-3 py-2 text-xs disabled:opacity-50" style={{background:'#1769b5',color:'#fff'}} onClick={()=>merge.mutate()}>{merge.isPending?'Merging…':'Merge Customer'}</button></div></section></div>,document.body)}

 <section className="clp-summary-frame" aria-label="Ledger Summary">
  <h2 className="clp-frame-heading">Ledger Summary</h2>
  <div className="clp-summary-row">
   <Stat label="Total Outstanding" value={formatMoney(sum(eligible,'balance_amount'))} accent="neutral"/>
   <Stat label="Credit Issued" value={formatMoney(sum(eligible,'credit_amount'))}/>
   <Stat label="Amount received" value={formatMoney(sum(eligible,'total_received_amount'))}/>
   <Stat label="Overdue" value={formatMoney(sum(eligible.filter(r=>r.due_date<today()),'balance_amount'))}/>
   <Stat label="Pending Approval" value={formatMoney(sum(eligible.filter(r=>r.approval_status.startsWith('Pending')),'balance_amount'))}/>
   <Stat label="Correction" value={formatMoney(sum(eligible.filter(r=>r.approval_status.startsWith('Correction')),'balance_amount'))}/>
   <Stat label="Rejected" value={formatMoney(sum(scoped.filter(r=>r.approval_status.startsWith('Rejected')),'balance_amount'))}/>
  </div>
 </section>
 <section className="clp-panel clp-ledger-panel" aria-label="Customer ledger">
  <div className="clp-panel-head"><div className="clp-tabs" role="tablist" aria-label="Ledger views">{['Credit Dispatch History','Transaction Ledger'].map(x=><button role="tab" aria-selected={tab===x} type="button" key={x} onClick={()=>setTab(x)} className={tab===x?'clp-tab active':'clp-tab'}>{x==='Credit Dispatch History'?<FileText size={15}/>:<ReceiptText size={15}/>}<span>{x}</span></button>)}</div>{tab==='Credit Dispatch History'&&<label className="clp-search clp-inline-search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={search ? '' : 'Search dispatch, document, status…'} aria-label="Search credits"/></label>}<div className="clp-head-right">{tab==='Credit Dispatch History'&&<div className="clp-office-badges clp-header-office-badges" aria-label="Office wise outstanding">{offices.map(branch=><span className="clp-office-badge" key={branch}>{branch.replace(/_/g,' ')} · {formatMoney(sum(dispatches.filter(r=>r.branch===branch&&included(r)),'balance_amount'))}</span>)}</div>}{tab==='Credit Dispatch History'&&<label className="clp-status clp-inline-status"><ChevronDown aria-hidden="true" size={13} className="clp-status-chevron"/><select aria-label="Credit status" value={filter} onChange={e=>setFilter(e.target.value)}>{['All','Outstanding','Pending Approval','Correction','Overdue','Payment Pending','Pending Payment','Partial Payment','Closed','Rejected'].map(x=><option key={x}>{x}</option>)}</select></label>}</div></div>
  {tab==='Credit Dispatch History'?<>

   <div className="clp-table-wrap"><table className="clp-table"><thead><tr><th>Dispatch / Office</th><th>Document</th><th>Issued</th><th>Due</th><th className="numeric">Credit</th><th className="numeric">Received</th><th className="numeric">Balance</th><th>Status</th></tr></thead><tbody>{creditPageRows.map(row=><tr key={row.id} className="clp-clickable-row" role="link" tabIndex={0} aria-label={"Open credit dispatch "+(row.dispatch_no||row.document_no)} onClick={()=>window.location.assign("/credit-dispatch/view?id="+encodeURIComponent(row.id))} onKeyDown={(event)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();window.location.assign("/credit-dispatch/view?id="+encodeURIComponent(row.id));}}}><td><Link className="clp-dispatch-link" to={'/credit-dispatch/view?id='+row.id} onClick={(event)=>event.stopPropagation()}>{row.dispatch_no??row.document_no}<ArrowUpRight size={13}/></Link><small>{row.branch.replace(/_/g,' ')}</small></td><td><strong>{row.document_type}</strong><small>{row.document_no||'—'}</small></td><td className="clp-date">{dateLabel(row.document_date)}</td><td className="clp-date">{dateLabel(row.due_date)}</td><td className="numeric">{formatMoney(row.credit_amount)}</td><td className="numeric clp-positive">{formatMoney(row.total_received_amount)}</td><td className="numeric clp-strong">{formatMoney(row.balance_amount)}</td><td><span className={'clp-status-label '+(statusOf(row).includes('Pending')?'pending':statusOf(row).includes('Rejected')?'rejected':statusOf(row).includes('Closed')?'closed':'neutral')}>{statusOf(row)}</span></td></tr>)}</tbody></table>{!searched.length&&<div className="clp-empty">No matching credit records for this selection.</div>}</div>
   </>:<><div className="clp-transaction-note"><Layers size={15}/> Transaction entries for {office==='All'?'all offices':office.replace(/_/g,' ')} · Running balance is calculated from ledger entries.</div><div className="clp-table-wrap"><table className="clp-table"><thead><tr><th>Date</th><th>Particulars</th><th>Document</th><th>Office</th><th className="numeric">Debit</th><th className="numeric">Credit</th><th className="numeric">Balance</th></tr></thead><tbody>{transactionPageRows.map((row,i)=><tr key={row.dispatch_id+'-'+i}><td className="clp-date">{dateLabel(row.transaction_date)}</td><td><strong>{row.entry_type}</strong><small>{row.particulars}</small></td><td><strong>{row.document_type}</strong><small>{row.document_no}</small></td><td>{row.branch.replace(/_/g,' ')}</td><td className="numeric">{formatMoney(row.debit)}</td><td className="numeric clp-positive">{formatMoney(row.credit)}</td><td className="numeric clp-strong">{formatMoney(row.balance)}</td></tr>)}</tbody></table>{!transactions.length&&<div className="clp-empty">No transactions for this selection.</div>}</div></>}
 <div className={`clp-pagination ${tab==='Credit Dispatch History' ? 'clp-office-pagination' : ''}`}><TablePagination page={currentPage} onPageChange={setPage} total={totalRows}/></div></section>
 </div>;
}
