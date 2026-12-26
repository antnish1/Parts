import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { Download, Eye, FileText, FileUp, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PageCard } from '../../components/ui/PageCard';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { acceptInstallationEntry, getInstallationDocumentUrl, getInstallationEntry, INSTALLATION_VIEWER_PROFILE_ID, submitInstallationEntry, uploadInstallationDocument, type InstallationDocumentType } from '../../services/installations.service';
import { downloadInstallationReport } from './installationReport';
import './InstallationDetailReference.css';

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

  const specs = [
    ['Name',primaryItem?.description || equipmentType],
    ['Equipment No.',entry.equipment_no || '—'],
    ['Equipment Type',equipmentType],
    ['Part No.',primaryItem?.part_no || '—'],
    ['Quantity',String((entry.portal_installation_items??[]).reduce((total,item)=>total+Number(item.quantity||0),0))],
    ['Branch',entry.branch],
    ['Customer Name',entry.customer_name],
    ['Description',primaryItem?.description || '—'],
  ];
  const entryInfo = [
    ['Invoice Date',new Date(entry.invoice_date).toLocaleDateString('en-IN')],
    ['Branch',entry.branch],
    ['Customer',entry.customer_name],
    ['JCB Invoice No.',entry.jcb_invoice_no || entry.invoice_no],
    ['Equipment Type',equipmentType],
    ['Status',statusLabel(entry.status)],
  ];
  const references = [
    ['Equipment No.',entry.equipment_no || (entry.status==='PENDING'?'Pending':'-')],
    ['JCB Invoice No.',entry.jcb_invoice_no || (entry.status==='PENDING'?'Pending':'-')],
    ['DBMS No.',entry.dbms_no || '-'],
    ['DBMS Invoice No.',entry.dbms_invoice_no || (entry.status==='PENDING'?'Pending':'-')],
    ['SVR No.',entry.svr_no || (entry.status==='PENDING'?'Pending':'-')],
    ['Equipment Registration No.',entry.equipment_registration_no || 'Pending'],
    ['Submitted',entry.branch_submitted_at ? new Date(entry.branch_submitted_at).toLocaleString('en-IN') : '-'],
    ['Accepted',entry.accepted_at ? new Date(entry.accepted_at).toLocaleString('en-IN') : '-'],
  ];
  return <div className="installation-detail-reference w-full max-w-none pb-6 text-slate-100">
    <div className="installation-unified-card">
    <header className="installation-detail-header">
      <div className="installation-header-title">
        <span className="installation-header-icon"><FileText className="h-6 w-6"/></span>
        <h1>Official Installation File</h1>
        <span className="installation-equipment-badge">{entry.equipment_no || entry.entry_no}</span>
      </div>
      <div className="installation-header-actions">
{isAcceptanceStage?<button type="button" onClick={handleReport} disabled={reportBusy} className="installation-report-button"><FileText className="h-4 w-4"/>{reportBusy?'Preparing…':'Download'}</button>:null}
        <button type="button" onClick={()=>navigate('/installations')} className="installation-back-button">Back</button>
      </div>
    </header>
    <main className="installation-file-panel">
      <section className="installation-file-section">
        <h2 className="installation-section-label">File Information &amp; Specifications</h2>
        <InstallationInfoRows fields={specs}/>
        {(entry.portal_installation_items??[]).length>1?<div className="installation-additional-parts"><strong>Additional Parts</strong>{entry.portal_installation_items?.slice(1).map(item=><span key={item.id}>{item.part_no} · {item.description} · Qty {item.quantity}</span>)}</div>:null}
      </section>
      <section className="installation-file-section">
        <h2 className="installation-section-label">Entry Information</h2>
        <InstallationInfoRows fields={entryInfo}/>
      </section>
      <section className="installation-file-section">
        <h2 className="installation-section-label">Installation References</h2>
        <InstallationInfoRows fields={references}/>
      </section>
      <section className="installation-file-section">
        <h2 className="installation-section-label">Uploaded Documents</h2>
        <div className="installation-document-list">
          {(['JCB_INVOICE','DBMS_INVOICE','SVR'] as InstallationDocumentType[]).map(type=>{
            const doc=docs.find(d=>d.document_type===type);
            return <div key={type} className="installation-document-row">
              <div className="installation-document-kind"><span>{type.replace(/_/g,' ')}</span><strong>{type==='JCB_INVOICE'?(entry.jcb_invoice_no||'Pending'):type==='DBMS_INVOICE'?(entry.dbms_invoice_no||'Pending'):(entry.svr_no||'Pending')}</strong></div>
              <span className="installation-document-name" title={doc?.file_name || ''}>{doc?.file_name || 'Not uploaded'}</span>
              <span className="installation-document-meta">{doc?sizeLabel(doc.file_size):'—'}</span>
              <span className="installation-document-meta">{doc?new Date(doc.uploaded_at).toLocaleDateString('en-IN'):'—'}</span>
              <div className="installation-document-actions">
                {doc?<><button type="button" onClick={()=>openDocument(doc.storage_path)} className="installation-preview-button" aria-label={`Preview ${type.replace(/_/g,' ')}`} title="Preview"><Eye className="h-4 w-4"/></button><button type="button" onClick={()=>openDocument(doc.storage_path,true)} className="installation-download-button" aria-label={`Download ${type.replace(/_/g,' ')}`} title="Download"><Download className="h-4 w-4"/></button></>:null}
                {entry.status==='PENDING'&&canComplete?<label className="installation-upload-button"><FileUp className="h-3 w-3"/>{uploading===type?'Uploading…':doc?'Replace File':'Upload File'}<input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" disabled={Boolean(uploading)} onChange={e=>handleUpload(type,e.target.files?.[0])}/></label>:null}
              </div>
            </div>;
          })}
        </div>
      </section>
    </main>
    </div>
    {entry.status==='PENDING'&&canComplete?<div className="mt-3 rounded-xl border border-[#3b3b3b] bg-[#151515] text-slate-100 p-4"><h3 className="text-sm font-semibold">Stage Two Completion</h3><p className="mt-1 text-xs text-slate-400">Assigned branch users, Manager, HQ and Developer may complete this entry.</p><div className={`mt-3 grid gap-3 md:grid-cols-2 ${entry.jcb_invoice_no ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}><label className="text-xs font-semibold">Equipment No.<input value={equipmentNo} onChange={(e)=>setEquipmentNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border px-3 uppercase"/></label>{!entry.jcb_invoice_no?<label className="text-xs font-semibold">JCB Invoice No.<input value={jcbNo} onChange={(e)=>setJcbNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border px-3 uppercase"/></label>:null}<label className="text-xs font-semibold">DBMS Invoice No.<input value={dbmsInvoiceNo} onChange={(e)=>setDbmsInvoiceNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border px-3 uppercase"/></label><label className="text-xs font-semibold">SVR No.<input value={svrNo} onChange={(e)=>setSvrNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border px-3 uppercase"/></label></div><div className="mt-3 flex justify-end"><button disabled={!equipmentNo.trim()||(!entry.jcb_invoice_no&&!jcbNo.trim())||!dbmsInvoiceNo.trim()||!svrNo.trim()||submitMutation.isPending} onClick={()=>setConfirmAction('submit')} className="h-9 rounded-md bg-amber-400 px-5 text-xs font-semibold text-black disabled:bg-[#dbe7f1] disabled:text-slate-400 disabled:opacity-100">{submitMutation.isPending?'Submitting…':'Submit Documents'}</button></div></div>:null}
    {entry.status==='ACCEPTANCE_PENDING'&&isServiceCrm?<div className="mt-3 rounded-xl border border-[#b9d5ef] bg-amber-400/10 p-4"><h3 className="text-sm font-semibold text-amber-400">Service CRM Acceptance</h3><p className="mt-1 text-xs text-slate-400">Review all invoice and SVR documents before recording the equipment registration number.</p><label className="mt-3 block max-w-md text-xs font-semibold">Equipment Registration No.<input value={registrationNo} onChange={(e)=>setRegistrationNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border border-[#525252] bg-[#242424] text-white px-3 uppercase"/></label><button disabled={!registrationNo.trim()||acceptMutation.isPending} onClick={()=>setConfirmAction('accept')} className="mt-3 h-9 rounded-md bg-amber-400 px-5 text-xs font-semibold text-black disabled:bg-[#dbe7f1] disabled:text-slate-400 disabled:opacity-100">{acceptMutation.isPending?'Accepting…':'Accept Entry'}</button></div>:null}
    {message?<p className="mt-3 rounded-md border border-[#b9d5ef] bg-amber-400/10 p-3 text-sm text-amber-400">{message}</p>:null}
    <ConfirmDialog open={confirmAction==='submit'} title="Submit installation documents?" message="Mark this entry as Acceptance Pending and send it to Service CRM for equipment registration and final acceptance?" confirmLabel="Submit for Acceptance" busy={submitMutation.isPending} onCancel={()=>setConfirmAction(null)} onConfirm={()=>submitMutation.mutate()}/>
    <ConfirmDialog open={confirmAction==='accept'} title="Accept installation entry?" message={`Confirm equipment registration number ${registrationNo || '-'} and mark this entry as Accepted.`} confirmLabel="Accept Entry" tone="success" busy={acceptMutation.isPending} onCancel={()=>setConfirmAction(null)} onConfirm={()=>acceptMutation.mutate()}/>
  </div>;
}
function Info({label,value}:{label:string;value:string}) { return <div className="installation-info-item"><p className="installation-info-label">{label}</p><p className="installation-info-value">{value}</p></div>; }

function InstallationInfoRows({fields}:{fields:string[][]}) {
  const rows: string[][][] = [];
  for (let i = 0; i < fields.length; i += 6) rows.push(fields.slice(i,i+6));
  return <div className="installation-info-rows">
    {rows.map((row,index)=><div key={index} className={`installation-info-grid installation-grid-cols-${row.length}`}>
      {row.map(([label,value])=><Info key={label} label={label} value={value}/>)}
    </div>)}
  </div>;
}
