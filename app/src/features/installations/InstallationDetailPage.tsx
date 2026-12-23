import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { Download, Eye, FileText, FileUp, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PageCard } from '../../components/ui/PageCard';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { acceptInstallationEntry, getInstallationDocumentUrl, getInstallationEntry, INSTALLATION_VIEWER_PROFILE_ID, submitInstallationEntry, uploadInstallationDocument, type InstallationDocumentType } from '../../services/installations.service';
import { downloadInstallationReport } from './installationReport';

const normalizeBranch = (value?: string | null) => String(value ?? '').trim().toUpperCase().replace(/\s+/g,'_');
const statusLabel = (status:string) => status === 'ACCEPTANCE_PENDING' ? 'Acceptance Pending' : status.charAt(0)+status.slice(1).toLowerCase();
function sizeLabel(value:number) { return value >= 1024*1024 ? `${(value/1024/1024).toFixed(1)} MB` : `${Math.round(value/1024)} KB`; }

export function InstallationDetailPage() {
  const { installationId = '' } = useParams(); const navigate = useNavigate(); const queryClient = useQueryClient(); const { profile, session } = useAuth();
  const query = useQuery({ queryKey:['installation-entry',installationId], queryFn:()=>getInstallationEntry(installationId), enabled:Boolean(installationId) });
  const entry = query.data; const [equipmentNo,setEquipmentNo] = useState(''); const [jcbNo,setJcbNo] = useState(''); const [dbmsInvoiceNo,setDbmsInvoiceNo] = useState(''); const [svrNo,setSvrNo] = useState(''); const [registrationNo,setRegistrationNo] = useState(''); const [message,setMessage] = useState(''); const [uploading,setUploading] = useState<string>(''); const [confirmAction,setConfirmAction] = useState<'submit'|'accept'|null>(null); const [reportBusy,setReportBusy] = useState(false);
  const assignedBranch = Boolean(entry && normalizeBranch(profile?.branch) === normalizeBranch(entry.branch));
  const privilegedCompleter = ['admin','manager','director','developer','hq'].includes(profile?.role ?? '');
  const canComplete = assignedBranch || privilegedCompleter;
  const isServiceCrm = profile?.id === INSTALLATION_VIEWER_PROFILE_ID || session?.user?.id === INSTALLATION_VIEWER_PROFILE_ID;
  const docs = (entry?.portal_installation_documents ?? []).filter((doc)=>doc.is_active);
  async function refresh() { await queryClient.invalidateQueries({ queryKey:['installation-entry',installationId] }); await queryClient.invalidateQueries({ queryKey:['installation-entries'] }); await queryClient.invalidateQueries({queryKey:['installation-pending-count']}); await query.refetch(); }
  async function handleUpload(type:InstallationDocumentType,file?:File) { if (!file) return; try { setUploading(type); setMessage(''); await uploadInstallationDocument(installationId,type,file); await refresh(); setMessage(`${type.replace(/_/g,' ')} uploaded successfully.`); } catch(e) { setMessage(e instanceof Error?e.message:'Upload failed.'); } finally { setUploading(''); } }
  async function openDocument(path:string,download=false) { const url = await getInstallationDocumentUrl(path); if (download) { const link=document.createElement('a'); link.href=url; link.download=''; link.target='_blank'; link.click(); } else window.open(url,'_blank','noopener,noreferrer'); }
  async function handleReport(){if(!entry)return;try{setReportBusy(true);setMessage('');await downloadInstallationReport(entry);}catch(e){setMessage(e instanceof Error?e.message:'Could not generate report.');}finally{setReportBusy(false);}}
  const submitMutation = useMutation({ mutationFn:()=>submitInstallationEntry(installationId,equipmentNo,entry?.jcb_invoice_no || jcbNo,dbmsInvoiceNo,svrNo), onSuccess:async()=>{setConfirmAction(null);setMessage('Entry submitted and marked Acceptance Pending.'); await refresh();}, onError:(e)=>{setConfirmAction(null);setMessage(e instanceof Error?e.message:'Could not submit entry.');} });
  const acceptMutation = useMutation({ mutationFn:()=>acceptInstallationEntry(installationId,registrationNo), onSuccess:async()=>{setConfirmAction(null);setMessage('Entry accepted successfully.'); await refresh();}, onError:(e)=>{setConfirmAction(null);setMessage(e instanceof Error?e.message:'Could not accept entry.');} });
  if (query.isLoading) return <PageCard eyebrow="Installation Management" title="Loading entry…" description=""/>;
  if (!entry || query.error) return <PageCard eyebrow="Installation Management" title="Installation Entry" description=""><p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">Could not load this installation entry.</p></PageCard>;
  const isAcceptanceStage = entry.status === 'ACCEPTANCE_PENDING' || entry.status === 'ACCEPTED';
  const primaryItem = entry.portal_installation_items?.[0];
  const equipmentType = entry.equipment_type==='ROCK_BREAKER'?'Rock Breaker':'Engine';
  const detailFields = [
    ['Equipment No.',entry.equipment_no || '—'],
    ['Equipment Type',equipmentType],
    ['Part No.',primaryItem?.part_no || '—'],
    ['Description',primaryItem?.description || '—'],
    ['Quantity',String((entry.portal_installation_items??[]).reduce((total,item)=>total+Number(item.quantity||0),0))],
    ['Branch',entry.branch],
    ['Customer',entry.customer_name],
  ];
  return <div className="w-full max-w-none space-y-3 pb-6 text-slate-100">
    <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#45413a] bg-[#1c1c1c] px-4 py-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-base font-semibold text-white md:text-xl">OFFICIAL INSTALLATION FILE · {entry.equipment_no || entry.entry_no}</h1>
          <span className="rounded-md border border-amber-500/30 bg-amber-400/10 px-2 py-1 text-xs font-semibold text-amber-300">{statusLabel(entry.status)}</span>
        </div>
        <p className="mt-1 text-xs text-slate-400">Review the complete documentation and download a formal report for the official file.</p>
      </div>
      {isAcceptanceStage?<button onClick={handleReport} disabled={reportBusy} className="inline-flex h-9 items-center gap-2 rounded-md bg-amber-400 px-4 text-xs font-semibold text-black disabled:opacity-50"><FileText className="h-4 w-4"/>{reportBusy?'Preparing…':'Download Report'}</button>:null}
    </header>
    <div className="grid items-start gap-3 lg:grid-cols-[minmax(260px,28%)_minmax(0,1fr)]">
      <aside className="rounded-xl border border-[#3b3b3b] bg-[#191919] p-4">
        <img src="/WhatsApp%20Image%202026-12-23%20at%2012.58.19.jpeg" alt={primaryItem?.description || equipmentType} className="aspect-[4/3] w-full rounded-lg object-cover" />
        <h2 className="mt-3 text-base font-semibold text-white">{primaryItem?.description || equipmentType}</h2>
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4">
          {detailFields.map(([label,value])=><Info key={label} label={label} value={value}/>)}
        </div>
        {(entry.portal_installation_items??[]).length>1?<div className="mt-4 border-t border-[#383838] pt-3"><h3 className="mb-2 text-[10px] font-semibold uppercase text-slate-400">Additional Parts</h3>{entry.portal_installation_items?.slice(1).map(item=><div key={item.id} className="mb-2 text-xs text-slate-200">{item.part_no} · {item.description} · Qty {item.quantity}</div>)}</div>:null}
      </aside>
      <div className="min-w-0 space-y-3">
        <section className="rounded-xl border border-[#3b3b3b] bg-[#191919] p-3">
          <h2 className="mb-2 text-[10px] font-semibold uppercase text-slate-200">Entry Information</h2>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            <Info label="Invoice Date" value={new Date(entry.invoice_date).toLocaleDateString('en-IN')}/>
            <Info label="Branch" value={entry.branch}/>
            <Info label="Customer Name" value={entry.customer_name}/>
            <Info label="JCB Invoice No." value={entry.jcb_invoice_no || entry.invoice_no}/>
            <Info label="Equipment Type" value={equipmentType}/>
            <Info label="Status" value={statusLabel(entry.status)}/>
          </div>
        </section>
        <section className="rounded-xl border border-[#3b3b3b] bg-[#191919] p-3">
          <h2 className="mb-2 text-[10px] font-semibold uppercase text-slate-200">Installation References</h2>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <Info label="Equipment No." value={entry.equipment_no || (entry.status==='PENDING'?'Pending':'-')}/>
            <Info label="JCB Invoice No." value={entry.jcb_invoice_no || (entry.status==='PENDING'?'Pending':'-')}/>
            <Info label="DBMS No." value={entry.dbms_no || '-'}/>
            <Info label="DBMS Invoice No." value={entry.dbms_invoice_no || (entry.status==='PENDING'?'Pending':'-')}/>
            <Info label="SVR No." value={entry.svr_no || (entry.status==='PENDING'?'Pending':'-')}/>
            <Info label="Equipment Registration No." value={entry.equipment_registration_no || 'Pending'}/>
            <Info label="Branch Submitted On" value={entry.branch_submitted_at ? new Date(entry.branch_submitted_at).toLocaleString('en-IN') : '-'}/>
            <Info label="Accepted On" value={entry.accepted_at ? new Date(entry.accepted_at).toLocaleString('en-IN') : '-'}/>
          </div>
        </section>
        <section className="rounded-xl border border-[#3b3b3b] bg-[#191919] p-3">
          <h2 className="mb-2 text-[10px] font-semibold uppercase text-slate-200">Uploaded Documents</h2>
          <div className="grid gap-2 md:grid-cols-3">{(['JCB_INVOICE','DBMS_INVOICE','SVR'] as InstallationDocumentType[]).map(type=>{const doc=docs.find(d=>d.document_type===type);return <div key={type} className="min-w-0 rounded-lg border border-[#3b3b3b] bg-[#242424] p-3"><div className="flex items-center gap-2"><FileText className="h-5 w-5 text-amber-400"/><div className="min-w-0"><p className="text-[10px] uppercase text-slate-400">{type.replace(/_/g,' ')}</p><p className="truncate text-xs font-semibold">{type==='JCB_INVOICE'?(entry.jcb_invoice_no||'Pending'):type==='DBMS_INVOICE'?(entry.dbms_invoice_no||'Pending'):(entry.svr_no||'Pending')}</p></div></div>{doc?<div className="mt-3 border-t border-[#3b3b3b] pt-2"><p className="truncate text-xs font-semibold" title={doc.file_name}>{doc.file_name}</p><p className="mt-1 text-[10px] text-slate-400">{sizeLabel(doc.file_size)} · {new Date(doc.uploaded_at).toLocaleDateString('en-IN')}</p><div className="mt-2 flex flex-wrap gap-2"><button onClick={()=>openDocument(doc.storage_path)} className="inline-flex items-center gap-1 rounded border border-[#525252] px-2 py-1 text-[11px]"><Eye className="h-3 w-3"/>Preview</button><button onClick={()=>openDocument(doc.storage_path,true)} className="inline-flex items-center gap-1 rounded border border-[#525252] px-2 py-1 text-[11px]"><Download className="h-3 w-3"/>Download</button></div></div>:<p className="mt-3 text-xs text-amber-300">Not uploaded</p>}{entry.status==='PENDING'&&canComplete?<label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-md bg-amber-400 px-3 py-2 text-xs font-semibold text-black"><FileUp className="h-4 w-4"/>{uploading===type?'Uploading…':doc?'Replace File':'Upload File'}<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" disabled={Boolean(uploading)} onChange={e=>handleUpload(type,e.target.files?.[0])}/></label>:null}</div>})}</div>
        </section>
      </div>
    </div>
    {entry.status==='PENDING'&&canComplete?<div className="mt-3 rounded-xl border border-[#3b3b3b] bg-[#151515] text-slate-100 p-4"><h3 className="text-sm font-semibold">Stage Two Completion</h3><p className="mt-1 text-xs text-slate-400">Assigned branch users, Manager, HQ and Developer may complete this entry.</p><div className={`mt-3 grid gap-3 md:grid-cols-2 ${entry.jcb_invoice_no ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}><label className="text-xs font-semibold">Equipment No.<input value={equipmentNo} onChange={(e)=>setEquipmentNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border px-3 uppercase"/></label>{!entry.jcb_invoice_no?<label className="text-xs font-semibold">JCB Invoice No.<input value={jcbNo} onChange={(e)=>setJcbNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border px-3 uppercase"/></label>:null}<label className="text-xs font-semibold">DBMS Invoice No.<input value={dbmsInvoiceNo} onChange={(e)=>setDbmsInvoiceNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border px-3 uppercase"/></label><label className="text-xs font-semibold">SVR No.<input value={svrNo} onChange={(e)=>setSvrNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border px-3 uppercase"/></label></div><div className="mt-3 flex justify-end"><button disabled={!equipmentNo.trim()||(!entry.jcb_invoice_no&&!jcbNo.trim())||!dbmsInvoiceNo.trim()||!svrNo.trim()||submitMutation.isPending} onClick={()=>setConfirmAction('submit')} className="h-9 rounded-md bg-amber-400 px-5 text-xs font-semibold text-black disabled:bg-[#dbe7f1] disabled:text-slate-400 disabled:opacity-100">{submitMutation.isPending?'Submitting…':'Submit Documents'}</button></div></div>:null}
    {entry.status==='ACCEPTANCE_PENDING'&&isServiceCrm?<div className="mt-3 rounded-xl border border-[#b9d5ef] bg-amber-400/10 p-4"><h3 className="text-sm font-semibold text-amber-400">Service CRM Acceptance</h3><p className="mt-1 text-xs text-slate-400">Review all invoice and SVR documents before recording the equipment registration number.</p><label className="mt-3 block max-w-md text-xs font-semibold">Equipment Registration No.<input value={registrationNo} onChange={(e)=>setRegistrationNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border border-[#525252] bg-[#242424] text-white px-3 uppercase"/></label><button disabled={!registrationNo.trim()||acceptMutation.isPending} onClick={()=>setConfirmAction('accept')} className="mt-3 h-9 rounded-md bg-amber-400 px-5 text-xs font-semibold text-black disabled:bg-[#dbe7f1] disabled:text-slate-400 disabled:opacity-100">{acceptMutation.isPending?'Accepting…':'Accept Entry'}</button></div>:null}
    {message?<p className="mt-3 rounded-md border border-[#b9d5ef] bg-amber-400/10 p-3 text-sm text-amber-400">{message}</p>:null}
    <div className="mt-3 flex flex-wrap gap-2"><button onClick={()=>navigate('/installations')} className="h-9 rounded-md border border-[#525252] bg-[#242424] px-4 text-xs font-semibold text-slate-300">Back to Installations</button>{isAcceptanceStage?<button onClick={handleReport} disabled={reportBusy} className="inline-flex h-9 items-center gap-2 rounded-md border border-amber-500/50 bg-[#242424] px-4 text-xs font-semibold text-amber-400"><Download className="h-4 w-4"/>Download Report</button>:null}</div>
    <ConfirmDialog open={confirmAction==='submit'} title="Submit installation documents?" message="Mark this entry as Acceptance Pending and send it to Service CRM for equipment registration and final acceptance?" confirmLabel="Submit for Acceptance" busy={submitMutation.isPending} onCancel={()=>setConfirmAction(null)} onConfirm={()=>submitMutation.mutate()}/>
    <ConfirmDialog open={confirmAction==='accept'} title="Accept installation entry?" message={`Confirm equipment registration number ${registrationNo || '-'} and mark this entry as Accepted.`} confirmLabel="Accept Entry" tone="success" busy={acceptMutation.isPending} onCancel={()=>setConfirmAction(null)} onConfirm={()=>acceptMutation.mutate()}/>
  </div>;
}
function Info({label,value}:{label:string;value:string}) { return <div className="min-w-0 rounded-lg border border-[#353535] bg-[#242424] px-3 py-2"><p className="text-[10px] text-slate-400">{label}</p><p className="mt-0.5 break-words text-xs font-medium text-slate-100">{value}</p></div>; }
