import { TablePagination } from '../../components/tables/TablePagination';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Building2, Download, FileText, Filter, Layers, ReceiptText, Wallet, Search } from 'lucide-react';
import './CreditCustomerLedgerPremium.css';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { formatMoney, deriveCreditDispatchRecoveryStatus, type CreditDispatchRecord } from '../../services/creditDispatch.service';
import { getCreditCustomerLedger } from '../../services/creditCustomer.service';

const statusOf = (row: CreditDispatchRecord) => row.approval_status === 'Approved' ? deriveCreditDispatchRecoveryStatus(row) : row.approval_status;
const included = (row: CreditDispatchRecord) => row.approval_status !== 'Draft' && !row.approval_status.startsWith('Rejected');
const today = () => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function Stat({label,value,accent='neutral'}:{label:string;value:string;accent?:string}) {return <div className={'clp-stat clp-stat--'+accent}><span>{label}</span><strong>{value}</strong></div>}
const dateLabel=(v:string)=>{const d=new Date(v+'T12:00:00');return Number.isNaN(d.getTime())?v:new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',year:'numeric'}).format(d)};
export function CreditCustomerLedgerPage() {
 const customerId = new URLSearchParams(window.location.search).get('id') ?? '';
 const [tab,setTab]=useState('Credit Dispatch History');
 const [filter,setFilter]=useState('All');
 const [office,setOffice]=useState('All');
 const [search,setSearch]=useState('');
 const [page,setPage]=useState(1);
 useEffect(()=>{setPage(1);},[search,filter,office,tab]);
 const query=useQuery({queryKey:['credit-customer-ledger',customerId],queryFn:()=>getCreditCustomerLedger(customerId),enabled:!!customerId,refetchOnMount:'always'});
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
 const currentPage=Math.min(page,Math.max(1,Math.ceil(totalRows/15)));
 const creditPageRows=searched.slice((currentPage-1)*15,currentPage*15);
 const transactionPageRows=transactions.slice((currentPage-1)*15,currentPage*15);
 const exportLedger=()=>{const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(filtered.map(row=>({Dispatch:row.dispatch_no,Office:row.branch,Document:row.document_no,Issued:row.document_date,Due:row.due_date,Credit:row.credit_amount,Received:row.total_received_amount,Balance:row.balance_amount,Approval:row.approval_status,Status:statusOf(row)}))),'Credits');XLSX.utils.book_append_sheet(book,XLSX.utils.json_to_sheet(transactions),'Transactions');XLSX.writeFile(book,'customer-ledger.xlsx')};
 return <div data-cd-theme="ledger" className="cd-shell clp-shell">
 <header className="clp-hero">
  <div className="clp-identity"><Link className="clp-back" to="/credit-dispatch/customers" aria-label="Back to customer ledger"><ArrowLeft size={16}/></Link><div className="clp-avatar"><Building2 size={21}/></div><div className="clp-identity-copy"><span className="clp-eyebrow">CREDIT OPERATIONS <span>/ CUSTOMER LEDGER</span></span><h1 title={summary.customer_name}>{summary.customer_name}</h1><p>{summary.mobile_no||'No mobile'} <span>•</span> {summary.customer_type} <span>•</span> {offices.length} {offices.length===1?'office':'offices'}</p></div></div>
  <div className="clp-hero-actions"><label className="clp-office"><Building2 size={15}/><select aria-label="Office" value={office} onChange={e=>setOffice(e.target.value)}>{['All',...offices].map(x=><option key={x} value={x}>{x==='All'?'All Offices':x.replace(/_/g,' ')}</option>)}</select></label><button className="clp-export" type="button" onClick={exportLedger}><Download size={15}/>Export Excel</button></div>
 </header>
 <section className="clp-overview" aria-label="Credit financial overview">
  <div className="clp-overview-primary"><div className="clp-overview-label"><Wallet size={16}/> Total outstanding</div><div className="clp-overview-amount">{formatMoney(sum(eligible,'balance_amount'))}</div><div className="clp-overview-sub"><span>{eligible.filter(r=>Number(r.balance_amount)>0).length} open</span><span>{scoped.length} total credits</span></div></div>
  <div className="clp-overview-stats"><Stat label="Total credit issued" value={formatMoney(sum(eligible,'credit_amount'))} accent="blue"/><Stat label="Amount received" value={formatMoney(sum(eligible,'total_received_amount'))} accent="green"/><Stat label="Overdue exposure" value={formatMoney(sum(eligible.filter(r=>r.due_date<today()),'balance_amount'))} accent="amber"/><Stat label="Pending approval · included" value={formatMoney(sum(eligible.filter(r=>r.approval_status.startsWith('Pending')),'balance_amount'))}/><Stat label="Correction · included" value={formatMoney(sum(eligible.filter(r=>r.approval_status.startsWith('Correction')),'balance_amount'))}/><Stat label="Rejected · excluded" value={formatMoney(sum(scoped.filter(r=>r.approval_status.startsWith('Rejected')),'balance_amount'))}/></div>
 </section>
 <section className="clp-panel" aria-label="Customer ledger">
  <div className="clp-panel-head"><div className="clp-tabs" role="tablist" aria-label="Ledger views">{['Credit Dispatch History','Transaction Ledger'].map(x=><button role="tab" aria-selected={tab===x} type="button" key={x} onClick={()=>setTab(x)} className={tab===x?'clp-tab active':'clp-tab'}>{x==='Credit Dispatch History'?<FileText size={15}/>:<ReceiptText size={15}/>}<span>{x}</span></button>)}</div><span className="clp-count">{tab==='Credit Dispatch History'?searched.length:transactions.length} records</span></div>
  {tab==='Credit Dispatch History'?<>
   <div className="clp-toolbar"><label className="clp-search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search dispatch, document, status…" aria-label="Search credits"/></label><label className="clp-status"><Filter size={14}/><select aria-label="Credit status" value={filter} onChange={e=>setFilter(e.target.value)}>{['All','Outstanding','Pending Approval','Correction','Overdue','Payment Pending','Pending Payment','Partial Payment','Closed','Rejected'].map(x=><option key={x}>{x}</option>)}</select></label></div>
   <div className="clp-table-wrap"><table className="clp-table"><thead><tr><th>Dispatch / Office</th><th>Document</th><th>Issued</th><th>Due</th><th className="numeric">Credit</th><th className="numeric">Received</th><th className="numeric">Balance</th><th>Status</th><th aria-label="Open details"/></tr></thead><tbody>{creditPageRows.map(row=><tr key={row.id}><td><Link className="clp-dispatch-link" to={'/credit-dispatch/view?id='+row.id}>{row.dispatch_no??row.document_no}<ArrowUpRight size={13}/></Link><small>{row.branch.replace(/_/g,' ')}</small></td><td><strong>{row.document_type}</strong><small>{row.document_no||'—'}</small></td><td className="clp-date">{dateLabel(row.document_date)}</td><td className="clp-date">{dateLabel(row.due_date)}</td><td className="numeric">{formatMoney(row.credit_amount)}</td><td className="numeric clp-positive">{formatMoney(row.total_received_amount)}</td><td className="numeric clp-strong">{formatMoney(row.balance_amount)}</td><td><span className={'clp-status-label '+(statusOf(row).includes('Pending')?'pending':statusOf(row).includes('Rejected')?'rejected':statusOf(row).includes('Closed')?'closed':'neutral')}>{statusOf(row)}</span></td><td><Link className="clp-open" aria-label={'View '+(row.dispatch_no||'credit')} to={'/credit-dispatch/view?id='+row.id}><ArrowUpRight size={16}/></Link></td></tr>)}</tbody></table>{!searched.length&&<div className="clp-empty">No matching credit records for this selection.</div>}</div>
   <div className="clp-office-section"><div className="clp-section-title"><Building2 size={16}/><h2>Office-wise outstanding</h2><span>Included credit balances</span></div><div className="clp-office-grid">{offices.map(branch=><div className="clp-office-card" key={branch}><div><Building2 size={14}/><span>{branch.replace(/_/g,' ')}</span></div><strong>{formatMoney(sum(dispatches.filter(r=>r.branch===branch&&included(r)),'balance_amount'))}</strong></div>)}</div></div>
  </>:<><div className="clp-transaction-note"><Layers size={15}/> Transaction entries for {office==='All'?'all offices':office.replace(/_/g,' ')} · Running balance is calculated from ledger entries.</div><div className="clp-table-wrap"><table className="clp-table"><thead><tr><th>Date</th><th>Particulars</th><th>Document</th><th>Office</th><th className="numeric">Debit</th><th className="numeric">Credit</th><th className="numeric">Balance</th></tr></thead><tbody>{transactionPageRows.map((row,i)=><tr key={row.dispatch_id+'-'+i}><td className="clp-date">{dateLabel(row.transaction_date)}</td><td><strong>{row.entry_type}</strong><small>{row.particulars}</small></td><td><strong>{row.document_type}</strong><small>{row.document_no}</small></td><td>{row.branch.replace(/_/g,' ')}</td><td className="numeric">{formatMoney(row.debit)}</td><td className="numeric clp-positive">{formatMoney(row.credit)}</td><td className="numeric clp-strong">{formatMoney(row.balance)}</td></tr>)}</tbody></table>{!transactions.length&&<div className="clp-empty">No transactions for this selection.</div>}</div></>}
 <TablePagination page={currentPage} onPageChange={setPage} total={totalRows}/></section>
 </div>;
}
