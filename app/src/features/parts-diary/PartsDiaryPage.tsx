import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import { TablePagination } from '../../components/tables/TablePagination';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, ClipboardList, History, Info, Layers3, Plus, RefreshCw, Search, ShoppingCart, Warehouse, X, UserRound, Pencil, Trash2, ArrowLeftRight, PackageSearch } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import {
  addDiaryShortage, diaryToday, getDiaryItems, lookupDiaryPart, makeDiaryDraft, normalizeDiaryPart,
  suggestDiaryParts, updateDiaryShortage, diaryGroup, diaryLabel, type DiaryItem, type DiaryStock,
} from '../../services/partsDiary.service';
import type { TestPart } from '../../services/testPart.service';
import './parts-diary.css';

type Tab = 'today'|'pending'|'ordered'|'history';
const fmt = (value:number) => value.toLocaleString('en-IN',{maximumFractionDigits:2});
const formatDate = (value:string|null|undefined) => value ? value.split('-').reverse().join('/') : 'No upload';
function StockSummary({stock,loading=false}:{stock:DiaryStock|null|undefined;loading?:boolean}) {
 const [expanded,setExpanded]=useState(true);
 if(loading) return <div className="animate-pulse rounded-xl bg-slate-100 p-5 text-xs text-slate-500">Retrieving current inventory reports…</div>;
 if(!stock) return <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-500">Choose a valid part to see inventory across branches.</div>;
 return <div className="space-y-2">
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
   {[
    {label:'Available',value:stock.jabalpur?fmt(stock.jabalpur.qty):'—',color:'#1689d4',icon:<Warehouse className="h-4 w-4 shrink-0"/>},
    {label:'Total',value:fmt(stock.totalQty),color:'#18a66c',icon:<Layers3 className="h-4 w-4 shrink-0"/>},
    {label:'Pending Approval',value:fmt(stock.pendingQty||0),color:'#e9a10b',icon:<Info className="h-4 w-4 shrink-0"/>},
    {label:'In-Transit',value:fmt(stock.transitQty||0),color:'#8b40d5',icon:<PackageSearch className="h-4 w-4 shrink-0"/>},
   ].map(metric=><div key={metric.label} className="flex min-w-0 items-center justify-between gap-1 rounded-xl border bg-white px-2 py-2 shadow-sm" style={{borderColor:metric.color}}>
    <div className="flex min-w-0 items-center gap-1" style={{color:metric.color}}>{metric.icon}<span className="text-[10px] font-extrabold leading-tight text-[#14283b]">{metric.label}</span></div>
    <strong className="shrink-0 text-[14px] font-extrabold tabular-nums text-[#14283b]">{metric.value}</strong>
   </div>)}
  </div>
  <button className="flex w-full items-center justify-between rounded-lg bg-[#d8eff7] px-3 py-2 text-xs font-extrabold text-[#075469]" type="button" onClick={()=>setExpanded(x=>!x)}>
    BRANCH-WISE STOCK <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expanded?'rotate-180':''}`}/>
  </button>
  {expanded && <div className="overflow-hidden rounded-xl border border-slate-200 text-xs">
    {stock.branches.map(row=><div key={row.branch} className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 last:border-0">
     <div className="min-w-0 truncate font-bold text-slate-700">{row.branch.replace(/_/g,' ')}</div>
     <span className="font-black tabular-nums text-slate-800">{fmt(row.qty)}</span>
    </div>)}
  </div>}
 </div>;
}

function CompactDiaryStock({stock,loading=false}:{stock:DiaryStock|null|undefined;loading?:boolean}) {
 const [expanded,setExpanded]=useState(false);
 if(loading) return <div className="pd-mini-loading" role="status">Checking available stock and orders…</div>;
 if(!stock) return <div className="pd-mini-loading" role="status">Stock details unavailable</div>;
 const tiles=[
  {key:'jabalpur',label:'JP Parts',value:stock.jabalpur?fmt(stock.jabalpur.qty):'—',hint:'Jabalpur Parts uploaded stock',style:'pd-mini-blue'},
  {key:'all',label:'All Stock',value:fmt(stock.totalQty),hint:'Latest uploaded stock from all reporting branches',style:'pd-mini-mint'},
  {key:'pending',label:'Pending',value:fmt(stock.pendingQty||0),hint:'Pending approval in the shared Jabalpur group',style:'pd-mini-amber'},
  {key:'transit',label:'Transit',value:fmt(stock.transitQty||0),hint:'Unreceived dispatches in the shared Jabalpur group',style:'pd-mini-violet'},
 ];
 return <section className="pd-stock-compact" aria-label="Part inventory and order pipeline">
  <div className="pd-mini-grid">{tiles.map(tile=><div className={'pd-mini-tile '+tile.style} key={tile.key} title={tile.hint}>
   <span className="pd-mini-label">{tile.label}</span><strong className="pd-mini-value">{tile.value}</strong>
  </div>)}</div>
  <div className="pd-mini-meta">
   <span title="DBMS uploaded stock; totals use each reporting branch's latest report, not live physical counts.">Stock {formatDate(stock.jabalpur?.reportDate)} <Info className="inline h-3 w-3" aria-hidden="true"/></span>
   <button className="pd-mini-expand" type="button" aria-expanded={expanded} onClick={()=>setExpanded(x=>!x)}>Branch details <ChevronDown aria-hidden="true" className={expanded?'h-3.5 w-3.5 rotate-180':'h-3.5 w-3.5'}/></button>
  </div>
  {expanded&&<div className="pd-mini-detail">
   <div className="pd-mini-detail-title">Uploaded stock · {stock.branchCount} branches</div>
   {stock.branches.map(row=><div className="pd-mini-detail-row" key={row.branch}><span>{row.branch.replace(/_/g,' ')} <small>{formatDate(row.reportDate)}</small></span><strong>{fmt(row.qty)}</strong></div>)}
   <div className="pd-mini-detail-title pd-mini-detail-divider">Orders awaiting approval / in transit</div>
   {(stock.pipelineBranches||[]).map(row=><div className="pd-mini-detail-row" key={row.branch}><span>{row.branch.replace(/_/g,' ')}</span><strong>{fmt(row.pendingQty)} / {fmt(row.transitQty)}</strong></div>)}
   <p className="pd-mini-footnote">Stock is from DBMS uploads, not live physical counts. Pending includes awaiting approval; transit follows dispatch and receiving rules. Jabalpur includes BHL, HL, Parts and Warranty.</p>
  </div>}
 </section>;
}

function HeaderMetric({value,label,icon}:{value:number;label:string;icon:string}) {
 return <div className="pd-kpi-content"><img alt="" aria-hidden="true" src={`${import.meta.env.BASE_URL}icons/3d/${icon}.png`}/><div><p className="pd-kpi-label">{label}</p><p className="pd-kpi-value">{value}</p></div></div>;
}
export function PartsDiaryPage() {
  const fullscreenPageSize = useFullscreenPageSize(15);
 const {profile}=useAuth();
 const canViewAll=['admin','director','developer'].includes(profile?.role||'');
 const [viewBranch,setViewBranch]=useState('');
 const branch=canViewAll?viewBranch:profile?.branch||'';
 const canEdit=profile?.role==='branch'&&profile?.isActive&&!!branch&&branch!=='Unassigned';
 const canMaintain=(row:DiaryItem)=>!!profile?.isActive&&(
   row.created_by===profile.id || ['admin','developer'].includes(profile.role)
   || (profile.role==='manager'&&diaryGroup(row.branch)===diaryGroup(profile.branch||'')));
 const canConvert=(row:DiaryItem)=>!!profile?.isActive&&['branch','manager','admin','developer'].includes(profile.role)
  && (['admin','developer'].includes(profile.role)||diaryGroup(row.branch)===diaryGroup(profile.branch||''));
 const navigate=useNavigate();
 const qc=useQueryClient();
 const [tab,setTab]=useState<Tab>('today');
 const [search,setSearch]=useState('');
 const [page,setPage]=useState(1);
 const [showAdd,setShowAdd]=useState(false);
 const [partNo,setPartNo]=useState('');
 const [debounced,setDebounced]=useState('');
 const [selectedPartNo,setSelectedPartNo]=useState('');
 const [kind,setKind]=useState<'Stock'|'Customer'>('Stock');
 const [shortage,setShortage]=useState('1');
 const [customer,setCustomer]=useState('');
 const [machine,setMachine]=useState('');
 const [remarks,setRemarks]=useState('');
 const [showRemarks,setShowRemarks]=useState(false);
 const [entryError,setEntryError]=useState('');
 const [selected,setSelected]=useState<Record<string,boolean>>({});
 const [orderQty,setOrderQty]=useState<Record<string,string>>({});
 const [editing,setEditing]=useState<DiaryItem|null>(null);
 const [inspection,setInspection]=useState<DiaryItem|null>(null);
 const [deleteCandidate,setDeleteCandidate]=useState<DiaryItem|null>(null);
 const [deleting,setDeleting]=useState(false);
 const [editQty,setEditQty]=useState('');
 const [editRemarks,setEditRemarks]=useState('');
 const [message,setMessage]=useState('');
 const [showSuggestions,setShowSuggestions]=useState(true);
 useEffect(()=>{const t=setTimeout(()=>setDebounced(partNo.trim()),280);return ()=>clearTimeout(t);},[partNo]);
 const suggestionsQuery=useQuery({queryKey:['diary-part-suggest',debounced],queryFn:()=>suggestDiaryParts(debounced),enabled:showAdd&&debounced.length>=2,staleTime:60000,retry:1});
 const suggestions=suggestionsQuery.data||[];
 useEffect(()=>{
  if(!showAdd || !debounced || selectedPartNo) return;
  const exact=suggestions.find(p=>normalizeDiaryPart(p.part_no)===normalizeDiaryPart(debounced));
  if(exact) setSelectedPartNo(exact.part_no);
 },[suggestions,debounced,showAdd,selectedPartNo]);
 const detailQuery=useQuery({queryKey:['diary-part',selectedPartNo,branch],queryFn:()=>lookupDiaryPart(selectedPartNo,branch),enabled:showAdd&&!!selectedPartNo,staleTime:30000,retry:1});
 const item=detailQuery.data?.part;
 const match=!!item && normalizeDiaryPart(partNo)===normalizeDiaryPart(item.part_no);
 const inspectQuery=useQuery({queryKey:['diary-row-inspect',inspection?.part_no,inspection?.branch],queryFn:()=>lookupDiaryPart(inspection!.part_no,inspection!.branch),enabled:!!inspection,staleTime:30000});
 const diaryQuery=useQuery({queryKey:['parts-diary',branch],queryFn:()=>getDiaryItems(branch),enabled:canViewAll||!!branch&&branch!=='Unassigned',refetchInterval:30000});
 const entries=diaryQuery.data||[];
 const today=diaryToday();
 const pending=entries.filter(r=>!r.cancelled_at&&r.unresolved_qty>0);
 const [requirementFilter,setRequirementFilter]=useState("");
 const filtered=useMemo(()=>{
  const src=tab==='today'?entries.filter(r=>r.entry_date===today&&!r.cancelled_at):tab==='pending'?pending:tab==='ordered'?entries.filter(r=>!r.cancelled_at&&r.converted_qty>0):entries;
  const q=search.trim().toLowerCase();
  return src.filter(r=>(!requirementFilter||r.requirement_for===requirementFilter)&&(!q||[r.part_no,r.description,r.customer_name,r.machine_no,r.remarks,r.entered_by_name].some(v=>String(v||'').toLowerCase().includes(q))));
 },[entries,pending,tab,search,today,requirementFilter]);
 const totalPages=Math.max(1,Math.ceil(filtered.length/fullscreenPageSize));
 const currentPage=Math.min(page,totalPages);
 const pageRows=filtered.slice((currentPage-1)*fullscreenPageSize,currentPage*fullscreenPageSize);
 useEffect(()=>{setPage(1);},[tab,search,viewBranch,requirementFilter]);
 const countToday=entries.filter(r=>r.entry_date===today&&!r.cancelled_at).length;
 const countConverted=entries.filter(r=>r.converted_qty>0).length;
 const activeSelection=pending.filter(r=>selected[r.id]&&canConvert(r));
 const duplicates=pending.filter(r=>r.part_no===normalizeDiaryPart(partNo)&&r.requirement_for===kind&&(kind==='Stock'||(r.customer_name||'').trim().toLowerCase()===customer.trim().toLowerCase()));
 const invalidate=()=>qc.invalidateQueries({queryKey:['parts-diary']});
 const add=useMutation({
  mutationFn:()=>addDiaryShortage({branch,profileId:profile!.id,partNo:item!.part_no,requirementFor:kind,shortageQty:Number(shortage),customerName:customer,machineNo:machine,remarks}),
  onSuccess:()=>{setShowAdd(false);setPartNo('');setSelectedPartNo('');setKind('Stock');setShortage('1');setCustomer('');setMachine('');setRemarks('');setShowRemarks(false);setEntryError('');setMessage('Shortage added to the shared branch diary.');setTab('today');void invalidate();},
  onError:(error)=>setEntryError(error instanceof Error?error.message:'Unable to save shortage.'),
 });
 const edit=useMutation({
  mutationFn:(cancel:boolean)=>updateDiaryShortage(editing!.id,Number(editQty),editRemarks,cancel),
  onSuccess:()=>{setEditing(null);setMessage('Diary updated.');void invalidate();},
  onError:(error)=>setMessage(error instanceof Error?error.message:'Unable to update diary.'),
 });
 function selectPart(p:TestPart){setPartNo(p.part_no);setSelectedPartNo(p.part_no);setShowSuggestions(false);}
 function setPartInput(s:string){setPartNo(s.toUpperCase());setSelectedPartNo('');setShowSuggestions(true);}
 function submit(e:FormEvent){e.preventDefault();setEntryError('');if(!match)return setEntryError('Select a valid Part Master suggestion before saving.');if(!Number.isInteger(Number(shortage))||Number(shortage)<1)return setEntryError('Enter a whole-number physical shortage greater than zero.');add.mutate();}
 function orderBranch(row:DiaryItem) { return ['branch','manager'].includes(profile?.role||'') ? profile?.branch||row.branch : row.branch; }
 function convertRows(rows:DiaryItem[]) {
  setMessage('');
  try {
   if(!rows.length || rows.some(r=>!canConvert(r)))throw new Error('Not permitted to convert these entries.');
   const draft=makeDiaryDraft(orderBranch(rows[0]),rows,Object.fromEntries(rows.map(r=>[r.id,Number(orderQty[r.id]??r.unresolved_qty)])));
   navigate('/orders/new',{state:{diaryDraft:draft}});
  }catch(e){setMessage(e instanceof Error?e.message:'Unable to prepare order.');}
 }
 function previewOrder(){convertRows(activeSelection);}
 function openEdit(row:DiaryItem){if(!canMaintain(row))return;setMessage('');setEditing(row);setEditQty(String(row.shortage_qty));setEditRemarks(row.remarks);}
 function deleteRow(row:DiaryItem){
   if(!canMaintain(row))return;
   if(row.converted_qty>0||row.resolved_qty>0){setMessage('Order-linked or resolved entries cannot be deleted.');return;}
   setDeleteCandidate(row);
 }
 async function confirmDelete(){
   if(!deleteCandidate||deleting)return;
   setDeleting(true);
   try{
     await updateDiaryShortage(deleteCandidate.id,deleteCandidate.shortage_qty,deleteCandidate.remarks,true);
     setDeleteCandidate(null);
     setMessage('Entry removed from active diary; audit history preserved.');
     await invalidate();
   }catch(error){
     setMessage(error instanceof Error?error.message:'Unable to delete entry.');
   }finally{setDeleting(false);}
 }

 const tabs:Array<{id:Tab;label:string;count:number}>=[{id:'today',label:"Today's Diary",count:countToday},{id:'pending',label:'Pending Review',count:pending.length},{id:'ordered',label:'Ordered',count:countConverted},{id:'history',label:'History',count:entries.length}];
 return <div className="pd-root flex w-full min-w-0 flex-1 flex-col gap-2 pb-0 text-[#152c46]">
  <header className="pd-page-heading pd-unified-heading">
    <h1>Parts Diary</h1>
    <div className="pd-search pd-header-search flex h-9 items-center gap-2 rounded-lg border px-3"><Search className="h-4 w-4 shrink-0"/><input className="w-full min-w-0 bg-transparent text-xs font-medium outline-none" placeholder={search ? '' : 'Search part...'} value={search} onChange={e=>setSearch(e.target.value)} aria-label="Search diary entries"/>{search&&<button type="button" onClick={()=>setSearch('')} aria-label="Clear search" className="pd-quiet"><X className="h-4 w-4"/></button>}</div>
    <div className="pd-header-controls">
      {canEdit&&<button type="button" className="pd-primary pd-reference-action" onClick={()=>{setMessage('');setEntryError('');setShowAdd(true);}}><Plus className="h-4 w-4"/> Record Part Shortage</button>}
      <div className="pd-header-status-tabs" role="group" aria-label="Diary status">{tabs.map(x=><button key={x.id} type="button" className="pd-header-status-tab" aria-pressed={tab===x.id} onClick={()=>setTab(x.id)}><span>{x.id==='today'?'TODAY':x.id==='pending'?'PENDING':x.id==='ordered'?'ORDERED':'HISTORY'}</span><span className="pd-header-status-count">({x.count})</span></button>)}</div>
      {canViewAll&&<label className="pd-branch-wrap"><span className="sr-only">Branch view</span><select aria-label="Branch view" className="pd-field pd-branch-select" value={viewBranch} onChange={e=>setViewBranch(e.target.value)}><option value="">All branches</option>{[...new Set(entries.map(x=>diaryGroup(x.branch)))].sort().map(x=><option key={x} value={x}>{diaryLabel(x)}</option>)}</select></label>}
      <select className="pd-filter pd-requirement-select" aria-label="Filter requirement type" value={requirementFilter} onChange={e=>setRequirementFilter(e.target.value)}><option value="">All</option><option value="Stock">Stock</option><option value="Customer">Customer</option></select>
      
    </div>
  </header>
  <div className="pd-shell pd-records overflow-hidden rounded-2xl border border-[#d7e4f0] bg-white shadow-sm">
  {message&&<div role="status" className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900"><Info className="mt-0.5 h-4 w-4 shrink-0"/>{message}<button type="button" className="pd-quiet ml-auto" onClick={()=>setMessage('')} aria-label="Dismiss message"><X className="h-4 w-4"/></button></div>}
  {diaryQuery.isLoading?<div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Loading branch diary…</div>:
   diaryQuery.isError?<div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm font-semibold text-amber-800">Could not load diary: {diaryQuery.error instanceof Error?diaryQuery.error.message:'Please retry.'} <button className="pd-outline ml-2 rounded-lg px-3 py-1.5" type="button" onClick={()=>void diaryQuery.refetch()}>Retry</button></div>:
   filtered.length===0?<div className="pd-empty-state flex min-h-[220px] flex-1 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 py-5 text-center shadow-sm"><img src="/Glossy%20Clipboard%20with%20Megaphone%20and%20Checkmark.png" alt="" aria-hidden="true" className="mx-auto mb-3 h-36 w-36 max-w-full object-contain sm:h-44 sm:w-44" /><h2 className="text-lg font-black">{tab==='today'?'Your diary is ready':tab==='pending'?'No pending shortages':'No diary records found'}</h2><p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">{tab==='today'?'Record parts as soon as you notice a shortage. They will appear here for your entire branch.':tab==='pending'?'Outstanding requirements from all previous days appear automatically here.':'Try a different date, branch or search term.'}</p>{canEdit&&tab==='today'&&<button type="button" onClick={()=>setShowAdd(true)} className="pd-primary mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold"><Plus className="h-4 w-4"/> Add your first part</button>}</div>:
   <div className="pd-table-wrap overflow-hidden">
    <div className="hidden overflow-x-auto lg:block">
     <table className="w-full min-w-[1060px] text-left text-xs"><thead className="bg-[#edf3fa] text-[10px] font-black uppercase tracking-[.06em] text-slate-600"><tr><th className="px-4 py-3">Part No.</th><th className="px-3 py-3">Description</th><th className="px-3 py-3">Entered By</th><th className="px-3 py-3">For</th><th className="px-3 py-3">Shortage</th><th className="px-3 py-3">Ordered</th><th className="px-3 py-3">Pending</th><th className="px-3 py-3">Entry date</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Action</th></tr></thead>
      <tbody>{pageRows.map(row=>{const active=!row.cancelled_at&&row.unresolved_qty>0;return <tr key={row.id} className="border-t border-slate-100 hover:bg-[#f8fbff]"><td className="px-4 py-2"><div className="flex items-center gap-2.5">{canConvert(row)&&active&&<input type="checkbox" aria-label={`Select ${row.part_no}`} checked={!!selected[row.id]} onChange={e=>{setSelected(old=>({...old,[row.id]:e.target.checked}));setOrderQty(old=>({...old,[row.id]:old[row.id]||String(row.unresolved_qty)}));}} className="h-4 w-4 accent-[#153e75]"/>}<span className="font-black text-[#183b65] whitespace-nowrap">{row.part_no}</span></div></td>
       <td className="px-3 py-2"><p className="text-[11px] text-slate-500">{row.description}</p>{row.customer_name&&<p className="mt-1 text-[10px] text-violet-700">{row.customer_name}{row.machine_no?' · '+row.machine_no:''}</p>}{row.remarks&&<p className="mt-1 max-w-[250px] truncate text-[10px] text-slate-400">{row.remarks}</p>}</td>
       <td className="px-3 py-2"><div className="flex items-center gap-1.5 whitespace-nowrap"><span className="pd-avatar inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e5f0fe] text-[#1e60a4]"><UserRound className="h-3.5 w-3.5"/></span><span className="max-w-[125px] truncate text-[11px] font-extrabold text-[#25425f]" title={row.entered_by_name||"Unknown user"}>{row.entered_by_name||"Unknown user"}</span></div></td><td className="px-3 py-4"><span className={`pd-for-badge rounded-lg px-2 py-1 text-[10px] font-black ${row.requirement_for==='Stock'?'pd-for-stock':'pd-for-customer'}`}>{row.requirement_for.toUpperCase()}</span></td>
       <td className="px-3 py-4 font-black tabular-nums">{fmt(row.shortage_qty)}</td><td className="px-3 py-4 font-bold tabular-nums text-slate-600">{fmt(row.converted_qty)}</td><td className="px-3 py-4 font-black tabular-nums text-amber-700">{fmt(row.unresolved_qty)}</td><td className="px-3 py-4 text-slate-500">{formatDate(row.entry_date)}</td><td className="px-2 py-2">
        <span className={`pd-diary-status-badge ${row.cancelled_at?'pd-diary-status-deleted':active?'pd-diary-status-pending':'pd-diary-status-covered'}`}>{row.cancelled_at?'Deleted':active?'Pending':'Covered'}</span></td><td className="px-2 py-2"><div className="flex items-center gap-1.5 whitespace-nowrap">
        <button className="pd-icon-action pd-icon-view" type="button" title="View stock, pending approval and in-transit quantities" aria-label={`View stock for ${row.part_no}`} onClick={()=>setInspection(row)}><PackageSearch className="h-4 w-4"/></button>
        {canMaintain(row)&&!row.cancelled_at&&<button className="pd-icon-action pd-icon-edit" type="button" title="Edit" aria-label={`Edit ${row.part_no}`} onClick={()=>openEdit(row)}><Pencil className="h-4 w-4"/></button>}
        {canMaintain(row)&&active&&row.converted_qty===0&&row.resolved_qty===0&&<button className="pd-icon-action pd-icon-delete" type="button" title="Delete" aria-label={`Delete ${row.part_no}`} onClick={()=>deleteRow(row)}><Trash2 className="h-4 w-4"/></button>}
        {canConvert(row)&&active&&<button className="pd-icon-action pd-icon-convert" type="button" title="Convert to order" aria-label={`Convert ${row.part_no} to order`} onClick={()=>convertRows([row])}><ArrowLeftRight className="h-4 w-4"/></button>}
        {selected[row.id]&&active&&<label className="ml-1 inline-flex items-center gap-1 text-[10px] font-bold text-slate-600"><span>Qty</span><input aria-label={`Order Qty ${row.part_no}`} className="h-7 w-[54px] rounded-md border border-slate-300 bg-white px-1.5 text-center text-xs font-semibold text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-300" type="number" min="1" step="1" value={orderQty[row.id]??String(row.unresolved_qty)} onChange={e=>setOrderQty(o=>({...o,[row.id]:e.target.value}))}/></label>}
       </div></td>
      </tr>})}</tbody>
     </table>
    </div>
    <div className="grid gap-2 p-2 sm:grid-cols-2 lg:hidden">{pageRows.map(row=>{const active=!row.cancelled_at&&row.unresolved_qty>0;return <article key={row.id} className="rounded-lg border border-slate-200 p-2.5"><div className="flex items-start gap-2.5">{canConvert(row)&&active&&<input type="checkbox" aria-label={`Select ${row.part_no}`} checked={!!selected[row.id]} onChange={e=>{setSelected(o=>({...o,[row.id]:e.target.checked}));setOrderQty(o=>({...o,[row.id]:o[row.id]||String(row.unresolved_qty)}));}} className="mt-1 h-4 w-4 accent-[#153e75]"/>}<div className="min-w-0 flex-1"><p className="font-black text-[#153e75]">{row.part_no}</p><p className="text-xs text-slate-500">{row.description}</p><p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-[#4a759b]"><UserRound className="h-3 w-3"/>{row.entered_by_name||"Unknown user"}</p></div><span className={`pd-for-badge ${row.requirement_for==='Stock'?'pd-for-stock':'pd-for-customer'}`}>{row.requirement_for.toUpperCase()}</span></div>{row.customer_name&&<p className="mt-2 text-[11px] text-violet-700">{row.customer_name} · {row.machine_no||'Machine pending'}</p>}<div className="mt-1.5 grid grid-cols-3 gap-1 rounded-md bg-slate-50 py-1 text-center">{[['Shortage',row.shortage_qty],['Ordered',row.converted_qty],['Pending',row.unresolved_qty]].map(([label,n])=><div key={label}><p className="text-lg font-black tabular-nums">{fmt(Number(n))}</p><p className="text-[10px] text-slate-500">{label}</p></div>)}</div>{selected[row.id]&&active&&<label className="mt-2 block"><span className="pd-caption">Order Quantity</span><input className="pd-field" type="number" min="1" step="1" value={orderQty[row.id]??String(row.unresolved_qty)} onChange={e=>setOrderQty(o=>({...o,[row.id]:e.target.value}))}/></label>}<div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]"><span className="text-slate-500">{formatDate(row.entry_date)}</span><span className={active?'font-bold text-amber-700':'font-bold text-emerald-700'}>{row.cancelled_at?'Cancelled':active?'Pending':'Covered'}</span><span className="flex flex-wrap gap-2"><button type="button" className="pd-icon-action" title="View stock" aria-label={`View stock for ${row.part_no}`} onClick={()=>setInspection(row)}><PackageSearch className="h-4 w-4"/></button>{canMaintain(row)&&!row.cancelled_at&&<button type="button" className="pd-icon-action" title="Edit" aria-label={`Edit ${row.part_no}`} onClick={()=>openEdit(row)}><Pencil className="h-4 w-4"/></button>}{canMaintain(row)&&active&&row.converted_qty===0&&row.resolved_qty===0&&<button type="button" className="pd-icon-action pd-icon-delete" title="Delete" aria-label={`Delete ${row.part_no}`} onClick={()=>deleteRow(row)}><Trash2 className="h-4 w-4"/></button>}{canConvert(row)&&active&&<button type="button" className="pd-icon-action" title="Convert to order" aria-label={`Convert ${row.part_no} to order`} onClick={()=>convertRows([row])}><ArrowLeftRight className="h-4 w-4"/></button>}</span></div></article>})}</div>
   </div>}
  <TablePagination page={currentPage} onPageChange={setPage} total={filtered.length}/>
  </div>
  {activeSelection.length>0&&<div className="sticky bottom-16 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-white px-4 py-3 shadow-xl sm:bottom-3"><div><p className="text-sm font-black">{activeSelection.length} requirement{activeSelection.length===1?'':'s'} selected</p><p className="text-[11px] text-slate-500">Review Order Qty and complete New Order details</p></div><button type="button" className="pd-primary inline-flex min-h-11 items-center gap-2 rounded-xl px-5 text-sm font-extrabold" onClick={previewOrder}><ShoppingCart className="h-4 w-4"/> Review & Create Order <ArrowRight className="h-4 w-4"/></button></div>}

  {showAdd&&<div className="pd-modal" onMouseDown={e=>{if(e.target===e.currentTarget&&!add.isPending)setShowAdd(false);}} role="presentation">
   <form className="pd-dialog pd-entry-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="pd-entry-heading" aria-label="Add shortage to Parts Diary">
    <header className="pd-entry-header">
     <div className="pd-entry-heading"><h2 id="pd-entry-heading">Add Shortage</h2><span className="pd-entry-branch" title={branch}>{diaryLabel(branch)}</span></div>
     <button type="button" className="pd-entry-close" aria-label="Close entry" disabled={add.isPending} onClick={()=>setShowAdd(false)}><X className="h-4 w-4"/></button>
    </header>
    <div className="pd-entry-body">
     <div className="pd-entry-field">
      <label htmlFor="pd-part" className="pd-caption">Part number <span className="text-rose-500">*</span></label>
      <div className="pd-entry-search"><Search aria-hidden="true" className="h-4 w-4 text-[#5b789c]"/><input id="pd-part" autoFocus required autoComplete="off" className="pd-field" placeholder="Search part number" value={partNo} onChange={e=>setPartInput(e.target.value)} onFocus={()=>setShowSuggestions(true)} onKeyDown={e=>{if(e.key==='Enter'&&suggestions.length){e.preventDefault();selectPart(suggestions.find(x=>normalizeDiaryPart(x.part_no)===normalizeDiaryPart(partNo))||suggestions[0]);}}}/>{partNo&&<button type="button" className="pd-entry-clear" aria-label="Clear part number" onClick={()=>setPartInput('')}><X className="h-4 w-4"/></button>}</div>
      {showSuggestions&&partNo.trim().length>=2&&!match&&<div className="pd-entry-suggestions" role="listbox">{suggestionsQuery.isFetching?<div className="pd-entry-hint">Searching Part Master…</div>:suggestionsQuery.isError?<div className="pd-entry-hint text-rose-700">Lookup unavailable. Retry your search.</div>:suggestions.length===0?<div className="pd-entry-hint">No matching parts</div>:suggestions.map(p=><button className="pd-suggestion" type="button" role="option" aria-selected={false} key={p.part_no} onClick={()=>selectPart(p)}><span><strong className="block text-xs">{p.part_no}</strong><small className="block text-[10px] text-slate-500">{p.description||'Description unavailable'}</small></span><ArrowRight className="h-3.5 w-3.5 shrink-0 text-blue-600"/></button>)}</div>}
     </div>
     {match?<div className="pd-entry-verified">
      <span className="pd-entry-check"><Check className="h-4 w-4"/></span>
      <div className="pd-entry-partdata"><div className="pd-entry-parttitle"><strong>{item?.description||'No description on master'}</strong><span>Verified</span></div><p>{item?.part_no} · DNP ₹{fmt(Number(item?.dnp||0))} · {item?.cat1||item?.cat2||'Part Master'}</p></div>
     </div>:detailQuery.isError?<p className="pd-entry-error">Part lookup failed. Please select the part again.</p>:null}
     {match&&<CompactDiaryStock stock={detailQuery.data?.stock} loading={detailQuery.isFetching}/>}
     {duplicates.length>0&&<div className="pd-entry-duplicate" role="alert"><Info className="h-4 w-4 shrink-0"/><p><strong>{duplicates.length} open shortage(s)</strong> for this part. Add only if this is a new requirement.</p></div>}
     <div className="pd-entry-control-grid">
      <div><span className="pd-caption">Requirement for</span><div className="pd-entry-kind" role="group" aria-label="Requirement for">
       <button type="button" aria-pressed={kind==='Stock'} className={kind==='Stock'?'pd-entry-kind-btn pd-entry-kind-on':'pd-entry-kind-btn'} onClick={()=>setKind('Stock')}>Stock</button>
       <button type="button" aria-pressed={kind==='Customer'} className={kind==='Customer'?'pd-entry-kind-btn pd-entry-kind-on':'pd-entry-kind-btn'} onClick={()=>setKind('Customer')}>Customer</button>
      </div></div>
      <div><label htmlFor="pd-shortage-qty" className="pd-caption">Shortage Qty <span className="text-rose-500">*</span></label><div className="pd-entry-qty">
       <button type="button" aria-label="Decrease shortage quantity" disabled={Number(shortage)<=1} onClick={()=>setShortage(String(Math.max(1,Number(shortage||1)-1)))}>−</button>
       <input id="pd-shortage-qty" type="number" inputMode="numeric" min="1" step="1" required value={shortage} onChange={e=>setShortage(e.target.value)}/>
       <button type="button" aria-label="Increase shortage quantity" onClick={()=>setShortage(String(Math.max(0,Number(shortage)||0)+1))}>+</button>
      </div></div>
     </div>
     {kind==='Customer'&&<div className="pd-entry-customer-grid">
      <label><span className="pd-caption">Customer Name <span className="text-rose-500">*</span></span><input className="pd-field" required placeholder="Customer name" value={customer} onChange={e=>setCustomer(e.target.value)}/></label>
      <label><span className="pd-caption">Machine Number</span><input className="pd-field" placeholder="Optional" value={machine} onChange={e=>setMachine(e.target.value)}/></label>
     </div>}
     <div className="pd-entry-notes">
      <button className="pd-entry-note-toggle" type="button" aria-expanded={showRemarks||!!remarks} onClick={()=>setShowRemarks(v=>!v)}><Plus aria-hidden="true" className="h-3.5 w-3.5"/> {remarks?'Edit remarks':'Add remarks (optional)'} <ChevronDown aria-hidden="true" className={showRemarks?'h-3.5 w-3.5 rotate-180':'h-3.5 w-3.5'}/></button>
      {(showRemarks||!!remarks)&&<textarea rows={2} className="pd-field pd-entry-textarea" placeholder="Shortage reason or additional notes" value={remarks} onChange={e=>setRemarks(e.target.value)}/>}
     </div>
     {entryError&&<div className="pd-entry-error" role="alert">{entryError}</div>}
    </div>
    <footer className="pd-entry-footer"><button className="pd-outline pd-entry-cancel" type="button" disabled={add.isPending} onClick={()=>setShowAdd(false)}>Cancel</button><button className="pd-primary pd-entry-save" type="submit" disabled={!match||add.isPending}>{add.isPending?'Saving…':<><Check className="h-4 w-4"/> Save Shortage</>}</button></footer>
   </form>
  </div>}
  {inspection&&<div className="pd-modal" onMouseDown={e=>{if(e.target===e.currentTarget)setInspection(null);}}><div className="pd-dialog w-[min(94vw,720px)] max-w-none overflow-hidden rounded-2xl bg-white">
    <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#087d84] to-[#00515c] px-4 py-3">
      <div className="min-w-0"><p className="text-xs font-extrabold uppercase tracking-wide text-white">Part Availability & Order Pipeline</p><p className="mt-1 truncate text-sm font-bold text-white">{inspection.part_no} · {inspection.description}</p></div>
      <button type="button" className="rounded-lg p-2 text-white hover:bg-white/15" onClick={()=>setInspection(null)} aria-label="Close"><X className="h-5 w-5"/></button>
    </div>
    <div className="px-4 py-3">{inspectQuery.isError?<p className="text-xs text-rose-600">Unable to retrieve stock details.</p>:<StockSummary stock={inspectQuery.data?.stock} loading={inspectQuery.isFetching}/>}</div>
   </div></div>}
  {deleteCandidate&&<div className="pd-modal" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!deleting)setDeleteCandidate(null);}}>
   <div role="alertdialog" aria-modal="true" aria-labelledby="pd-delete-title" aria-describedby="pd-delete-description" className="pd-dialog w-[min(92vw,600px)] max-w-none overflow-hidden rounded-2xl border border-[#dbe6ef] bg-white shadow-2xl">
    <div className="flex items-center justify-between gap-3 border-b-2 border-[#46cbd0] bg-[#f8fcfd] px-5 py-3">
     <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#d3f6f8] text-[#008c99]"><Trash2 className="h-5 w-5"/></span><div><p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#64748b]">Parts Diary</p><h2 id="pd-delete-title" className="text-base font-semibold text-[#102f4b]">Delete shortage?</h2></div></div>
     <button type="button" disabled={deleting} aria-label="Close" onClick={()=>setDeleteCandidate(null)} className="rounded-lg p-1.5 text-[#587085] hover:bg-[#e9f1f8] disabled:opacity-50"><X className="h-4 w-4"/></button>
    </div>
    <div className="px-5 py-4">
     <div className="rounded-xl border border-[#e2e8f0] px-4 py-3">
      <p id="pd-delete-description" className="flex flex-wrap items-center gap-2 text-sm text-[#23374c]"><Info className="h-4 w-4 shrink-0 text-[#1687b5]"/> <span>Remove <strong>{deleteCandidate.part_no}</strong> from the active diary?</span></p>
      <span className="mt-2 inline-flex items-center rounded-full bg-[#d5f7f8] px-3 py-1 text-xs font-medium text-[#14566b]">{deleteCandidate.description}</span>
     </div>
    </div>
    <div className="flex justify-end gap-2 border-t border-[#e8edf3] bg-white px-5 py-3">
     <button type="button" disabled={deleting} onClick={()=>setDeleteCandidate(null)} className="min-h-9 rounded-lg border border-[#6d7e93] bg-[linear-gradient(180deg,#dce4eb_0%,#a3b1c0_48%,#6d7e93_100%)] px-4 text-xs font-semibold !text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.65),0_2px_4px_rgba(0,0,0,.15)] hover:brightness-105 disabled:opacity-50" style={{color:'#fff',WebkitTextFillColor:'#fff'}}>Keep entry</button>
     <button type="button" disabled={deleting} onClick={()=>void confirmDelete()} className="min-h-9 rounded-lg border border-[#b60f29] bg-[linear-gradient(180deg,#ff7183_0%,#e71b3d_48%,#ad0827_100%)] px-4 text-xs font-semibold !text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.6),0_2px_4px_rgba(0,0,0,.15)] hover:brightness-105 disabled:opacity-50" style={{color:'#fff',WebkitTextFillColor:'#fff'}}>{deleting?'Deleting...':'Delete shortage'}</button>
    </div>
   </div>
  </div>}
  {editing&&<div className="pd-modal" onMouseDown={e=>{if(e.target===e.currentTarget)setEditing(null);}}>
   <form onSubmit={e=>{e.preventDefault();edit.mutate(false);}} className="pd-dialog w-[min(94vw,720px)] max-w-none overflow-hidden rounded-2xl border border-[#dbe6ef] bg-white shadow-2xl">
    <div className="flex items-center justify-between gap-3 border-b border-[#dbe7ee] bg-[#f8fcfd] px-5 py-3">
     <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#008b96]">Parts Diary / Edit Entry</p>
     <button className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#dbe5ed] bg-white text-[#466278] hover:bg-[#e9f1f8]" type="button" onClick={()=>setEditing(null)} aria-label="Close"><X className="h-4 w-4"/></button>
    </div>
    <div className="border-b-2 border-[#1dbcc2] px-5 py-3">
     <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-base font-semibold tracking-tight text-[#102f4b]">Edit Shortage</h2>
      <span className="text-sm font-normal text-[#64748b]">{editing.part_no} · {editing.description}</span>
     </div>
    </div>
    <div className="space-y-3 px-5 py-4">
     <div className="grid gap-3 sm:grid-cols-2">
      <label className="block min-w-0"><span className="mb-1.5 block text-[11px] font-semibold text-[#25445e]">Physical Shortage Qty <span className="text-rose-600">*</span></span><input required min="1" step="1" type="number" className="h-10 w-full rounded-lg border border-[#ccdbe7] bg-white px-3 text-sm font-medium text-[#153750] outline-none focus:border-[#1687b5] focus:ring-2 focus:ring-[#1687b5]/15" value={editQty} onChange={e=>setEditQty(e.target.value)}/></label>
      <label className="block min-w-0"><span className="mb-1.5 block text-[11px] font-semibold text-[#25445e]">Remarks</span><textarea className="h-10 min-h-10 w-full resize-y rounded-lg border border-[#ccdbe7] bg-white px-3 py-2 text-sm font-normal text-[#153750] outline-none focus:border-[#1687b5] focus:ring-2 focus:ring-[#1687b5]/15" rows={1} placeholder="Add a short note..." value={editRemarks} onChange={e=>setEditRemarks(e.target.value)}/></label>
     </div>
     <p className="flex items-center gap-2 rounded-lg bg-[#e7f8fa] px-3 py-2 text-[11px] font-medium text-[#38677b]"><Info className="h-3.5 w-3.5 shrink-0"/> Already ordered quantities remain protected.</p>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e8edf3] bg-white px-5 py-3">
     <div>{editing.converted_qty===0&&<button className="inline-flex min-h-9 items-center justify-center rounded-lg border border-[#b60f29] bg-[linear-gradient(180deg,#ff7183_0%,#e71b3d_48%,#ad0827_100%)] px-4 text-xs font-semibold !text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.6),inset_0_-2px_2px_rgba(0,0,0,.16),0_2px_5px_rgba(0,0,0,.15)] hover:brightness-105 disabled:opacity-50" style={{color:'#fff',WebkitTextFillColor:'#fff'}} disabled={edit.isPending} type="button" onClick={()=>{setDeleteCandidate(editing);setEditing(null);}}>Cancel Shortage</button>}</div>
     <div className="flex gap-2"><button className="min-h-9 rounded-lg border border-[#6d7e93] bg-[linear-gradient(180deg,#dce4eb_0%,#a3b1c0_48%,#6d7e93_100%)] px-4 text-xs font-semibold !text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.65),0_2px_4px_rgba(0,0,0,.15)] hover:brightness-105" style={{color:'#fff',WebkitTextFillColor:'#fff'}} type="button" onClick={()=>setEditing(null)}>Cancel</button><button className="min-h-9 rounded-lg border border-[#008b98] bg-[linear-gradient(180deg,#70e7e6_0%,#00b4c0_48%,#007a8d_100%)] px-5 text-xs font-semibold !text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.65),0_2px_4px_rgba(0,0,0,.15)] hover:brightness-105 disabled:opacity-50" style={{color:'#fff',WebkitTextFillColor:'#fff'}} type="submit" disabled={edit.isPending}>{edit.isPending?'Saving...':'Save Changes'}</button></div>
    </div>
   </form>
  </div>}
 </div>;
}
