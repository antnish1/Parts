import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FilePlus2, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { PageCard } from '../../components/ui/PageCard';
import { developerDeleteInstallationEntry } from '../../services/developerOverrides.service';
import { INSTALLATION_VIEWER_PROFILE_ID, listInstallationEntries, type InstallationEntry, type InstallationStatus } from '../../services/installations.service';
import { InstallationDeveloperDeleteDialog } from './InstallationDeveloperDeleteDialog';

const normalizeBranch = (value?: string | null) => String(value ?? '').trim().toUpperCase().replace(/\s+/g, '_');
const displayStatus = (value: InstallationStatus | null | undefined) => value === 'ACCEPTANCE_PENDING' ? 'Acceptance Pending' : typeof value === 'string' && value.length > 0 ? value.charAt(0) + value.slice(1).toLowerCase() : 'Unknown';

export function InstallationListPage() {
  const PAGE_SIZE = useFullscreenPageSize(15);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { profile, session } = useAuth();
  const [params, setParams] = useSearchParams();
  const [deleteEntry, setDeleteEntry] = useState<InstallationEntry | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteMessage, setDeleteMessage] = useState('');
  const query = useQuery({ queryKey: ['installation-entries'], queryFn: listInstallationEntries, staleTime: 20000, refetchOnWindowFocus: true });
  const entries = useMemo(() => (Array.isArray(query.data) ? query.data.filter((entry): entry is InstallationEntry => Boolean(entry && typeof entry === 'object' && entry.id)) : []), [query.data]);
  const status = (params.get('status') ?? 'all') as InstallationStatus | 'all';
  const search = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1);
  const canCreate = ['admin','manager','director','developer','hq'].includes(profile?.role ?? '') || normalizeBranch(profile?.branch) === 'JABALPUR_PARTS';
  const isDeveloper = profile?.role === 'developer';
  const isServiceCrm = profile?.id === INSTALLATION_VIEWER_PROFILE_ID || session?.user?.id === INSTALLATION_VIEWER_PROFILE_ID;
  const filtered = useMemo(() => entries.filter((entry) => {
    const needle = search.trim().toLowerCase();
    return (status === 'all' || entry.status === status) && (!needle || [entry.entry_no, entry.invoice_no, entry.customer_name, entry.branch, entry.equipment_registration_no, entry.jcb_invoice_no, entry.dbms_no, entry.dbms_invoice_no, entry.svr_no].some((v) => String(v ?? '').toLowerCase().includes(needle)));
  }), [entries, search, status]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const totals = useMemo(() => ({
    all: entries.length,
    PENDING: entries.filter((e) => e.status === 'PENDING').length,
    ACCEPTANCE_PENDING: entries.filter((e) => e.status === 'ACCEPTANCE_PENDING').length,
    ACCEPTED: entries.filter((e) => e.status === 'ACCEPTED').length,
  }), [entries]);

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!deleteEntry) return;
      await developerDeleteInstallationEntry(deleteEntry.id, deleteReason);
    },
    onSuccess: async () => {
      const deletedRef = deleteEntry?.entry_no ?? 'Entry';
      setDeleteEntry(null);
      setDeleteReason('');
      setDeleteMessage(`${deletedRef} deleted successfully.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['installation-entries'] }),
        queryClient.invalidateQueries({ queryKey: ['installation-pending-count'] }),
      ]);
    },
    onError: (error) => setDeleteMessage(error instanceof Error ? error.message : 'Could not delete installation entry.'),
  });

  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (!value || value === 'all') next.delete(key); else next.set(key, value);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  const cards = [
    ['all','Total Entries',totals.all],
    ['PENDING','Pending',totals.PENDING],
    ['ACCEPTANCE_PENDING','Acceptance Pending',totals.ACCEPTANCE_PENDING],
    ['ACCEPTED','Accepted',totals.ACCEPTED],
  ] as const;

  const headerSearch = <label className="installation-header-search relative block" aria-label="Search installations">
    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9ca3af]" />
    <input value={search} onChange={(e) => update('q', e.target.value)} placeholder="Search registration" aria-label="Search entry, invoice, customer, branch, SVR or registration" className="h-9 w-full rounded-md border border-[#facc15] bg-[#121212] pl-8 pr-2 text-xs text-white placeholder:text-[#9ca3af] outline-none focus:border-[#facc15] focus:ring-1 focus:ring-[#facc15]" />
  </label>;
  const headerTabs = <div role="tablist" aria-label="Installation status filters" className="installation-header-tabs flex min-w-0 items-center gap-1 overflow-x-auto text-white">{cards.map(([key, label, count]) => {
    const active = status === key;
    return <button key={key} type="button" role="tab" aria-selected={active} onClick={() => update('status', key)} className={`installation-status-tab relative shrink-0 whitespace-nowrap rounded-md px-2 py-2 text-[11px] font-medium transition-colors hover:text-white ${active ? 'bg-[#252525] text-white after:absolute after:bottom-0 after:left-2 after:right-2 after:h-px after:bg-[#facc15]' : 'text-[#b7b7b7]'}`}>{label} <span className="installation-status-count inline-flex min-w-[30px] h-[26px] items-center justify-center rounded-full px-2 text-xs font-extrabold tabular-nums">{count}</span></button>;
  })}</div>;

  return <PageCard eyebrow="" title="Engine Installation Management" description="Engine and Rock Breaker installation documentation workflow"
    headerLeadingAction={<div className="installation-header-controls flex min-w-0 items-center gap-2">{headerSearch}{headerTabs}</div>}
    headerAction={canCreate ? <button onClick={() => navigate('/installations/new')} className="installation-header-add inline-flex h-9 shrink-0 items-center gap-2 rounded-md bg-[#ffd21f] px-3 text-xs font-semibold text-[#171717] hover:bg-[#d9a900]"><FilePlus2 className="h-4 w-4"/>Add New Entry</button> : null}>
    {isDeveloper ? <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">Developer override enabled: you can delete any Engine & Breaker entry regardless of its current stage. Every deletion requires a reason and is permanently audited.</div> : null}
    {isServiceCrm ? <div className="mb-3 rounded-lg border border-[#b9d5ef] bg-[#eef7ff] px-3 py-2 text-xs font-semibold text-[#0b4d8a]">Service CRM queue: Acceptance Pending entries require equipment registration and final acceptance.</div> : profile?.role==='viewer' ? <div className="mb-3 rounded-lg border border-[#d8e0ea] bg-[#f8fafc] px-3 py-2 text-xs text-[#526071]">Viewer access: all installation entries and reports are available in read-only mode.</div> : null}
    {deleteMessage ? <p className="mt-3 rounded-md border border-[#d8e0ea] bg-white p-2.5 text-xs font-semibold text-[#334155]">{deleteMessage}</p> : null}
    {query.error ? <p className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">Could not load installation entries.</p> : null}
    <div className="installation-records-card mt-3 flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#b99b39] bg-black"><div className="installation-records-scroll relative min-h-0 flex-1 overflow-auto"><table className="installation-records-table w-full min-w-[1160px] table-fixed text-left text-xs"><thead className="bg-[#eaf0f6] text-[10px] uppercase text-[#334155]"><tr><th className="w-[15%] px-3 py-2">Entry</th><th className="w-[9%] px-3 py-2">Date</th><th className="w-[9%] px-3 py-2">Type</th><th className="w-[12%] px-3 py-2">Branch</th><th className="w-[12%] px-3 py-2">Invoice</th><th className="w-[20%] px-3 py-2">Customer</th><th className="w-[5%] px-3 py-2 text-right">Qty</th><th className="w-[9%] px-3 py-2">Status</th><th className="w-[9%] px-3 py-2">Action</th></tr></thead><tbody>{visible.map((entry) => {
      const qty = (Array.isArray(entry.portal_installation_items) ? entry.portal_installation_items : []).reduce((sum,item) => sum + Number(item?.quantity || 0), 0);
      const action = entry.status === 'PENDING' ? 'Complete Entry' : entry.status === 'ACCEPTANCE_PENDING' && isServiceCrm ? 'Accept Entry' : entry.status === 'ACCEPTANCE_PENDING' ? 'Review & Report' : 'Open Report';
      return <tr key={entry.id} onClick={() => navigate(`/installations/${entry.id}`)} className={`cursor-pointer border-t border-[#e2e8f0]`}><td className="px-3 py-2 font-semibold text-[#075fb8] break-all">{entry.entry_no}</td><td className="px-3 py-2">{entry.invoice_date && !Number.isNaN(new Date(entry.invoice_date).getTime()) ? new Date(entry.invoice_date).toLocaleDateString('en-IN') : '—'}</td><td className="px-3 py-2">{entry.equipment_type === 'ROCK_BREAKER' ? 'Rock Breaker' : 'Engine'}</td><td className="truncate px-3 py-2">{entry.branch}</td><td className="truncate px-3 py-2">{entry.jcb_invoice_no || entry.invoice_no}</td><td className="truncate px-3 py-2">{entry.customer_name}</td><td className="px-3 py-2 text-right font-semibold">{qty}</td><td className="px-3 py-2"><span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${entry.status === 'ACCEPTED' ? 'bg-emerald-100 text-emerald-700' : entry.status === 'ACCEPTANCE_PENDING' ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-800'}`}>{displayStatus(entry.status)}</span></td><td className="px-3 py-2"><div className="flex items-center justify-start gap-2 whitespace-nowrap"><span className="installation-open-report font-semibold text-[#ffd21f]">{action}</span>{isDeveloper ? <button type="button" title="Delete entry" onClick={(event) => { event.stopPropagation(); setDeleteReason(''); setDeleteEntry(entry); }} className="inline-flex h-7 items-center gap-1 rounded-md border border-red-200 bg-white px-2 text-[10px] font-black text-red-700 hover:bg-red-50"><Trash2 className="h-3 w-3"/>Delete</button> : null}</div></td></tr>;
    })}</tbody></table>{!query.isLoading && filtered.length === 0 ? <div className="installation-records-empty absolute inset-x-0 top-9 bottom-0 flex flex-col items-center justify-center gap-3 px-6 text-center" role="status"><img src="/Glossy%20Clipboard%20with%20Megaphone%20and%20Checkmark.png" alt="" className="h-36 w-36 max-w-[45%] object-contain" /><p className="text-sm font-medium text-[#64748b]">No installation entries found.</p></div> : null}</div>
    {!query.isLoading ? <div data-page-pagination className="installation-records-pagination flex shrink-0 items-center justify-between border-t border-[#d8e0ea] bg-white px-3 py-2 text-xs"><span>Showing {filtered.length ? (safePage-1)*PAGE_SIZE+1 : 0}–{Math.min(safePage*PAGE_SIZE, filtered.length)} of {filtered.length}</span><div className="flex items-center gap-2"><button disabled={safePage<=1} onClick={() => update('page', String(safePage-1))} className="installation-page-nav h-8 rounded-md border border-[#64748b] bg-transparent px-3 text-[#cbd5e1] transition-colors hover:bg-[#374151] disabled:opacity-40">Previous</button><span>Page {safePage} of {pageCount}</span><button disabled={safePage>=pageCount} onClick={() => update('page', String(safePage+1))} className="installation-page-nav h-8 rounded-md border border-[#64748b] bg-transparent px-3 text-[#cbd5e1] transition-colors hover:bg-[#374151] disabled:opacity-40">Next</button></div></div> : null}
    </div>
    <InstallationDeveloperDeleteDialog entry={deleteEntry} reason={deleteReason} busy={deleteMutation.isPending} onReasonChange={setDeleteReason} onCancel={() => { if (!deleteMutation.isPending) { setDeleteEntry(null); setDeleteReason(''); } }} onConfirm={() => deleteMutation.mutate()} />
  </PageCard>;
}
