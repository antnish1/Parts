import { FormEvent, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Clock3, History, NotebookPen, Plus, Search, ShoppingCart, X } from 'lucide-react';
import { useAuth } from '../../auth/useAuth';
import { addDiaryShortage, diaryToday, getDiaryItems, makeDiaryDraft, updateDiaryShortage, type DiaryItem } from '../../services/partsDiary.service';

type Tab = 'today' | 'pending' | 'history';
const inputClass = 'w-full min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100';
const labelClass = 'mb-1 block text-xs font-bold text-slate-600';

export function PartsDiaryPage() {
  const { profile } = useAuth();
  const canViewAll = ['admin', 'director', 'developer'].includes(profile?.role || '');
  const [viewBranch, setViewBranch] = useState('');
  const branch = canViewAll ? viewBranch : profile?.branch || '';
  const canEdit = profile?.role === 'branch' && profile?.isActive && !!branch && branch !== 'Unassigned';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('today');
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [partNo, setPartNo] = useState('');
  const [kind, setKind] = useState<'Stock' | 'Customer'>('Stock');
  const [shortage, setShortage] = useState('1');
  const [customer, setCustomer] = useState('');
  const [machine, setMachine] = useState('');
  const [remarks, setRemarks] = useState('');
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [orderQty, setOrderQty] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<DiaryItem | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [message, setMessage] = useState('');

  const query = useQuery({
    queryKey: ['parts-diary', branch], queryFn: () => getDiaryItems(branch),
    enabled: (canViewAll || (!!branch && branch !== 'Unassigned')), refetchInterval: 30000,
  });
  const entries = query.data || [];
  const today = diaryToday();
  const pending = entries.filter((item) => !item.cancelled_at && item.unresolved_qty > 0);
  const filtered = useMemo(() => {
    const source = tab === 'today' ? entries.filter((item) => item.entry_date === today)
      : tab === 'pending' ? pending : entries;
    const term = search.trim().toLowerCase();
    return source.filter((item) => !term || [item.part_no, item.description, item.customer_name, item.machine_no, item.remarks]
      .some((value) => String(value || '').toLowerCase().includes(term)));
  }, [entries, pending, search, tab, today]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['parts-diary', branch] });
  const add = useMutation({
    mutationFn: () => addDiaryShortage({
      branch, profileId: profile!.id, partNo, requirementFor: kind,
      shortageQty: Number(shortage), customerName: customer, machineNo: machine, remarks,
    }),
    onSuccess: () => {
      setMessage('Shortage added to the shared branch diary.');
      setPartNo(''); setShortage('1'); setRemarks(''); setCustomer(''); setMachine('');
      setShowAdd(false); void invalidate();
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : 'Unable to add shortage.'),
  });
  const edit = useMutation({
    mutationFn: (cancelled: boolean) => updateDiaryShortage(editing!.id, Number(editQty), editRemarks, cancelled),
    onSuccess: () => { setEditing(null); setMessage('Diary updated.'); void invalidate(); },
    onError: (error) => setMessage(error instanceof Error ? error.message : 'Unable to update diary.'),
  });
  const selectedItems = pending.filter((item) => selected[item.id]);
  const currentDuplicates = pending.filter((item) =>
    item.part_no === partNo.replace(/\s+/g, '').toUpperCase() && item.requirement_for === kind);

  function previewOrder() {
    setMessage('');
    try {
      const draft = makeDiaryDraft(branch, selectedItems, Object.fromEntries(
        selectedItems.map((item) => [item.id, Number(orderQty[item.id] ?? item.unresolved_qty)])));
      navigate('/orders/new', { state: { diaryDraft: draft } });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to prepare order.');
    }
  }

  function submitAdd(event: FormEvent) { event.preventDefault(); setMessage(''); add.mutate(); }
  function openEdit(item: DiaryItem) { setEditing(item); setEditQty(String(item.shortage_qty)); setEditRemarks(item.remarks); setMessage(''); }
  const tabs: Array<{ id: Tab; label: string; count: number }> = [
    { id: 'today', label: 'Today', count: entries.filter((item) => item.entry_date === today).length },
    { id: 'pending', label: 'Pending', count: pending.length },
    { id: 'history', label: 'History', count: entries.length },
  ];

  return <div className="mx-auto max-w-6xl space-y-4 text-slate-900">
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-blue-50 p-3 text-[#153f76]"><NotebookPen className="h-6 w-6" /></span>
          <div><h1 className="text-xl font-black tracking-tight">Parts Diary</h1>
            <p className="text-xs text-slate-500">{branch} · Shared branch shortage register · {today}</p></div>
        </div>
        {canEdit && <button type="button" onClick={() => { setShowAdd(true); setMessage(''); }} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#173b72] px-4 text-sm font-bold text-white hover:bg-[#245596]"><Plus className="h-4 w-4" /> Add Shortage</button>}
      </div>
      {canViewAll && <label className="mt-3 block text-xs font-bold text-slate-600">Branch view
        <select className={inputClass} value={viewBranch} onChange={(event) => setViewBranch(event.target.value)}>
          <option value="">All branches</option>
          {[...new Set(entries.map((item) => item.branch))].sort().map((value) => <option key={value} value={value}>{value}</option>)}
          {viewBranch && !entries.some((item) => item.branch === viewBranch) && <option value={viewBranch}>{viewBranch}</option>}
        </select>
      </label>}
      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        {[{ label: 'Today', value: tabs[0].count, Icon: NotebookPen }, { label: 'Pending', value: pending.length, Icon: Clock3 },
          { label: 'Converted', value: entries.filter((item) => item.converted_qty > 0).length, Icon: CheckCircle2 }].map(({ label, value, Icon }) =>
          <div key={label} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
            <Icon className="mb-1 h-4 w-4 text-[#173b72]" />
            <p className="text-xl font-black tabular-nums">{value}</p><p className="text-xs font-medium text-slate-500">{label}</p></div>)}
      </div>
      <div className="mt-4 flex gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Diary sections">
        {tabs.map((item) => <button type="button" role="tab" aria-selected={tab===item.id} key={item.id}
          onClick={() => setTab(item.id)}
          className={`min-w-0 flex-1 rounded-lg px-2 py-2 text-xs font-bold transition sm:text-sm ${tab===item.id?'bg-white text-[#173b72] shadow-sm':'text-slate-600'}`}>
          {item.id === 'history' && <History className="mr-1 inline h-3 w-3" />}{item.label} <span className="text-[10px] opacity-70">({item.count})</span>
        </button>)}
      </div>
      <label className="mt-3 flex items-center gap-2 rounded-xl border border-slate-200 px-3 focus-within:border-blue-400">
        <Search className="h-4 w-4 text-slate-400" />
        <input aria-label="Search diary parts" className="h-11 w-full bg-transparent text-sm outline-none" placeholder="Search part, customer or machine" value={search} onChange={(event)=>setSearch(event.target.value)} />
        {search && <button type="button" aria-label="Clear search" onClick={()=>setSearch('')}><X className="h-4 w-4" /></button>}
      </label>
    </div>

    {message && <div role="status" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-blue-900">{message}</div>}
    {query.isLoading ? <div className="rounded-xl bg-white p-8 text-center text-sm text-slate-500">Loading diary…</div> :
      query.isError ? <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Diary is unavailable: {query.error instanceof Error ? query.error.message : 'Database request failed'}. The diary migration may not be deployed yet.
      </div> :
      filtered.length === 0 ? <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No matching diary entries.</div> :
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((item) => {
          const active = !item.cancelled_at && item.unresolved_qty > 0;
          return <article key={item.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              {canEdit && active && <input aria-label={`Select ${item.part_no}`} type="checkbox" className="mt-1 h-4 w-4 accent-[#173b72]"
                checked={!!selected[item.id]} onChange={(event)=>{ setSelected((s)=>({...s,[item.id]:event.target.checked})); setOrderQty((s)=>({...s,[item.id]:s[item.id] || String(item.unresolved_qty)})); }}/>}
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-black">{item.part_no}</p>
                <p className="mt-1 text-xs text-slate-600">{item.description}</p></div>
              <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${item.requirement_for==='Stock'?'bg-blue-50 text-blue-700':'bg-violet-50 text-violet-700'}`}>{item.requirement_for.toUpperCase()}</span>
            </div>
            {item.customer_name && <p className="mt-2 text-xs text-slate-600">{item.customer_name} {item.machine_no ? `· ${item.machine_no}` : ''}</p>}
            <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center">
              <div><p className="text-lg font-black">{item.shortage_qty}</p><p className="text-[10px] text-slate-500">Shortage</p></div>
              <div><p className="text-lg font-black">{item.converted_qty}</p><p className="text-[10px] text-slate-500">Ordered</p></div>
              <div><p className="text-lg font-black">{item.unresolved_qty}</p><p className="text-[10px] text-slate-500">Pending</p></div>
            </div>
            {selected[item.id] && active && <label className="mt-3 block text-xs font-bold text-slate-700">Order Qty
              <input type="number" min="1" step="1" className={inputClass} value={orderQty[item.id] ?? String(item.unresolved_qty)}
                onChange={(event)=>setOrderQty((s)=>({...s,[item.id]:event.target.value}))} /></label>}
            {item.remarks && <p className="mt-2 text-xs text-slate-500">{item.remarks}</p>}
            <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
              <span>{item.entry_date}</span>
              <span className={active?'font-bold text-amber-700':'font-bold text-emerald-700'}>{item.cancelled_at?'Cancelled':active?'Pending':'Covered'}</span>
              {canEdit && active && <button type="button" className="font-bold text-[#173b72] underline" onClick={()=>openEdit(item)}>Edit</button>}
            </div>
          </article>;
        })}
      </div>
    }
    {canEdit && selectedItems.length > 0 && <div className="sticky bottom-20 z-10 rounded-2xl border border-blue-200 bg-white p-3 shadow-xl lg:bottom-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-bold">{selectedItems.length} shortage(s) selected <span className="block text-xs font-normal text-slate-500">Review quantities in New Order before submitting</span></p>
        <button type="button" onClick={previewOrder} className="flex min-h-11 items-center gap-2 rounded-xl bg-[#173b72] px-4 text-sm font-bold text-white"><ShoppingCart className="h-4 w-4" /> Create Order</button>
      </div>
    </div>}
    {showAdd && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-3" onClick={()=>setShowAdd(false)}>
      <form onSubmit={submitAdd} onClick={(event)=>event.stopPropagation()} className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between"><h2 className="text-lg font-black">Add Shortage</h2><button type="button" onClick={()=>setShowAdd(false)} aria-label="Close"><X className="h-5 w-5"/></button></div>
        <label><span className={labelClass}>Part number</span><input autoFocus required className={inputClass} value={partNo} onChange={(e)=>setPartNo(e.target.value)} placeholder="Enter Part Master number" /></label>
        {currentDuplicates.length>0 && <p className="rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">This part already has {currentDuplicates.length} open {kind} shortage(s). Confirm this is an additional shortage before saving.</p>}
        <label><span className={labelClass}>Requirement For</span><select className={inputClass} value={kind} onChange={(e)=>setKind(e.target.value as 'Stock'|'Customer')}><option value="Stock">STOCK</option><option value="Customer">CUSTOMER</option></select></label>
        {kind==='Customer' && <><label><span className={labelClass}>Customer Name</span><input required className={inputClass} value={customer} onChange={(e)=>setCustomer(e.target.value)} /></label>
          <label><span className={labelClass}>Machine Number</span><input className={inputClass} value={machine} onChange={(e)=>setMachine(e.target.value)} /></label></>}
        <label><span className={labelClass}>Physical Shortage Qty</span><input required type="number" min="1" step="1" className={inputClass} value={shortage} onChange={(e)=>setShortage(e.target.value)} /></label>
        <label><span className={labelClass}>Remarks (optional)</span><textarea rows={2} className={inputClass+' py-2'} value={remarks} onChange={(e)=>setRemarks(e.target.value)} /></label>
        <button disabled={add.isPending} className="min-h-11 w-full rounded-xl bg-[#173b72] font-bold text-white disabled:opacity-50">{add.isPending?'Saving…':'Save to Branch Diary'}</button>
      </form>
    </div>}
    {editing && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-3" onClick={()=>setEditing(null)}>
      <form onSubmit={(event)=>{event.preventDefault();edit.mutate(false);}} onClick={(event)=>event.stopPropagation()} className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5">
        <div className="flex items-center justify-between"><h2 className="text-lg font-black">Edit {editing.part_no}</h2><button type="button" onClick={()=>setEditing(null)} aria-label="Close"><X className="h-5 w-5"/></button></div>
        <label><span className={labelClass}>Physical Shortage Qty</span><input type="number" min="1" step="1" required className={inputClass} value={editQty} onChange={(e)=>setEditQty(e.target.value)} /></label>
        <label><span className={labelClass}>Remarks</span><textarea rows={2} className={inputClass+' py-2'} value={editRemarks} onChange={(e)=>setEditRemarks(e.target.value)} /></label>
        {editing.converted_qty > 0 && <p className="text-xs text-amber-700">Already converted quantity cannot be silently reduced.</p>}
        <div className="flex gap-2"><button type="button" className="min-h-10 flex-1 rounded-xl border border-slate-200" onClick={()=>setEditing(null)}>Cancel</button>
          <button type="submit" disabled={edit.isPending} className="min-h-10 flex-1 rounded-xl bg-[#173b72] text-sm font-bold text-white">Save Changes</button></div>
        {editing.converted_qty===0 && <button type="button" disabled={edit.isPending} className="text-xs font-semibold text-slate-500 underline" onClick={()=>edit.mutate(true)}>Cancel requirement</button>}
      </form>
    </div>}
  </div>;
}
