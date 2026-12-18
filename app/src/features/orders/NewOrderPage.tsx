import { Settings, Users, Wrench, Truck, UserRound, ShieldCheck, Phone, Search, Plus, ChevronUp, ChevronDown, Trash2, CloudUpload, Send } from 'lucide-react';
import './NewOrderPage.css';
import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { DiaryOrderDraft } from '../../services/partsDiary.service';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageCard } from '../../components/ui/PageCard';
import { Button } from '../../components/ui/Button';
import { ActionLoader, ButtonLoader, FeedbackModal } from '../../components/ui/FeedbackModal';
import { useAuth } from '../../auth/useAuth';
import { createTestOrder, type CreateTestOrderInput } from '../../services/testData.service';
import { addTestOrderComment } from '../../services/testOrderView.service';
import { ensureInitialOrderComment } from '../../services/initialOrderComment.service';
import { lookupTestPartByNo, type TestPart } from '../../services/testPart.service';
import { getTestBranches } from '../../services/testBranch.service';
import { getTestApprovers } from '../../services/testProfile.service';
import { getTestLast30QtyByBranchPart } from '../../services/testPartUsage.service';
import { getTestMachineByNo, normalizeMachineNo } from '../../services/testMachine.service';
import { parseBulkPartsFile } from '../../services/bulkParts.service';
import { normalizePartNo } from '../../lib/orderLogic';
import { OrderPlacedSummary } from './OrderPlacedSummary';

const inputClass = 'mt-1 h-9 w-full rounded-lg border border-[#263244] bg-[#0b1020] px-3 text-xs font-semibold text-white outline-none transition placeholder:text-[#6D8196] focus:border-[#38bdf8] focus:ring-2 focus:ring-[#38bdf8]/20 disabled:cursor-not-allowed disabled:opacity-55';
const tableInputClass = 'h-8 w-full rounded-lg border border-[#263244] bg-[#0b1020] px-2 text-xs font-semibold text-white outline-none transition focus:border-[#38bdf8] focus:ring-2 focus:ring-[#38bdf8]/20 disabled:cursor-not-allowed disabled:opacity-55';
const labelClass = 'text-[9px] font-black uppercase tracking-[0.12em] text-[#c7d2df]';
const sectionTitleClass = 'new-order-section-title';

type ItemLine = { lineId: number; partNo: string; description: string; dnp: string; qty: string; previous30dQty: number };
type OrderSummary = { orderNo: string; branch: string; orderType: string; orderFor: string; customerName: string; approverName: string; totalItems: number; totalValue: number; commentSaved: boolean | null; commentWarning: string | null; submittedComment: string };
type BranchOption = { id: string; branch_name: string; branch_code: string };

type OrderFormState = {
  branch: string;
  orderType: string;
  orderFor: string;
  approverId: string;
  machineNo: string;
  customerName: string;
  callId: string;
  warrantyStatus: string;
};

const defaultItem: ItemLine = { lineId: 1, partNo: '', description: '', dnp: '', qty: '', previous30dQty: 0 };
const fallbackBranches: BranchOption[] = [{ branch_name: 'Jabalpur BHL', branch_code: 'JBP_BHL', id: 'fallback' }];

function normalizeBranchKey(value: string | null | undefined) {
  return (value || '').trim().replace(/[\s_-]+/g, '').toUpperCase();
}

function resolveBranchName(branches: BranchOption[], value: string | null | undefined) {
  const key = normalizeBranchKey(value);
  if (!key) return '';
  const match = branches.find((branch) => normalizeBranchKey(branch.branch_name) === key || normalizeBranchKey(branch.branch_code) === key);
  return match?.branch_name ?? value?.trim() ?? '';
}

function createDefaultItem(): ItemLine {
  return { ...defaultItem, lineId: Date.now() };
}

function buildInitialForm(branch: string): OrderFormState {
  return { branch, orderType: '', orderFor: '', approverId: '', machineNo: '', customerName: '', callId: '', warrantyStatus: '' };
}

export function NewOrderPage() {
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [activeDiaryDraft, setActiveDiaryDraft] = useState<DiaryOrderDraft | null>(() => (location.state as { diaryDraft?: DiaryOrderDraft } | null)?.diaryDraft ?? null);
  const [diaryLoaded, setDiaryLoaded] = useState(false);
  const { profile, role } = useAuth();
  const { data: branches = [] } = useQuery({ queryKey: ['test-branches'], queryFn: getTestBranches });
  const { data: approvers = [] } = useQuery({ queryKey: ['test-approvers'], queryFn: getTestApprovers });
  const [message, setMessage] = useState('');
  const [machineStatus, setMachineStatus] = useState('');
  const [machineLookupLoading, setMachineLookupLoading] = useState(false);
  const [manualCustomerPrompt, setManualCustomerPrompt] = useState({ open: false, machineNo: '', customerName: '' });
  const [submitStarted, setSubmitStarted] = useState(false);
  const [bulkHasHeader] = useState(true);
  const [orderSummary, setOrderSummary] = useState<OrderSummary | null>(null);
  const [partLookupLineId, setPartLookupLineId] = useState<number | null>(null);
  const [partCache, setPartCache] = useState<Record<string, TestPart>>({});
  const [form, setForm] = useState<OrderFormState>(() => buildInitialForm('Jabalpur BHL'));
  const [items, setItems] = useState<ItemLine[]>([defaultItem]);
  const [orderComment, setOrderComment] = useState('');
  const [partSearch, setPartSearch] = useState('');

  const branchOptions = useMemo(() => {
    const list = (branches.length ? branches : fallbackBranches) as BranchOption[];
    if (role !== 'branch' || !profile?.branch) return list;
    const profileBranchName = resolveBranchName(list, profile.branch);
    if (!profileBranchName) return list;
    const exists = list.some((branch) => normalizeBranchKey(branch.branch_name) === normalizeBranchKey(profileBranchName));
    return exists ? list : [{ id: 'profile-branch', branch_name: profileBranchName, branch_code: profileBranchName }, ...list];
  }, [branches, profile?.branch, role]);

  const resetBranch = useMemo(() => {
    if (role === 'branch' && profile?.branch) return resolveBranchName(branchOptions, profile.branch) || 'Jabalpur BHL';
    return 'Jabalpur BHL';
  }, [branchOptions, profile?.branch, role]);

  const totalValue = useMemo(() => items.reduce((sum, item) => sum + Number(item.dnp || 0) * Number(item.qty || 0), 0), [items]);

  const mutation = useMutation({
    mutationFn: async (input: CreateTestOrderInput) => {
      const order = await createTestOrder(input);
      // Order creation is already successful: a comment retry must never create another order.
      const comment = await ensureInitialOrderComment(order.id, input.comment ?? '', order.initialCommentSaved, addTestOrderComment);
      return { ...order, ...comment, submittedComment: input.comment?.trim() ?? '' };
    },
    onSuccess: (order) => {
      const approver = approvers.find((item) => item.id === form.approverId);
      setSubmitStarted(false);
      setOrderSummary({ orderNo: order.order_no, branch: form.branch, orderType: form.orderType, orderFor: form.orderFor, customerName: form.customerName, approverName: approver?.full_name ?? '', totalItems: items.length, totalValue, commentSaved: order.commentSaved, commentWarning: order.commentWarning, submittedComment: order.submittedComment });
      setMessage('');
      setMachineStatus('');
      setManualCustomerPrompt({ open: false, machineNo: '', customerName: '' });
      setPartLookupLineId(null);
      setPartCache({});
      setForm(buildInitialForm(resetBranch));
      setItems([createDefaultItem()]);
      setOrderComment('');
      setPartSearch('');
      if (activeDiaryDraft) {
        setActiveDiaryDraft(null);
        navigate('/orders/new', { replace: true, state: null });
        queryClient.invalidateQueries({ queryKey: ['parts-diary'] });
      }
      queryClient.invalidateQueries({ queryKey: ['test-orders'] });
      queryClient.invalidateQueries({ queryKey: ['test-dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['order-list-paged'] });
    },
    onError: (error) => {
      setSubmitStarted(false);
      setMessage(error instanceof Error ? error.message : 'Order creation failed. Check write policies.');
    },
  });

  useEffect(() => {
    if (!activeDiaryDraft || diaryLoaded) return;
    setForm((current) => ({ ...current, branch: resolveBranchName(branchOptions, activeDiaryDraft.branch),
      orderType: activeDiaryDraft.orderFor === 'Stock' ? 'SOP' : '',
      orderFor: activeDiaryDraft.orderFor, machineNo: activeDiaryDraft.machineNo,
      customerName: activeDiaryDraft.customerName }));
    setItems(activeDiaryDraft.items.map((item, index) => ({ lineId: Date.now()+index, partNo: item.partNo,
      description: item.description, dnp: String(item.dnp), qty: String(item.qty), previous30dQty: 0 })));
    setPartCache(Object.fromEntries(activeDiaryDraft.items.map((item) => [item.partNo, {
      part_no: item.partNo, description: item.description, dnp: item.dnp, cat1: null, cat2: null,
    }])));
    setDiaryLoaded(true);
  }, [activeDiaryDraft, branchOptions, diaryLoaded]);

  const isOrderSubmitting = submitStarted || mutation.isPending;
  const isFormBusy = isOrderSubmitting || machineLookupLoading;

  useEffect(() => {
    if (role !== 'branch' || !profile?.branch) return;
    const nextBranch = resolveBranchName(branchOptions, profile.branch);
    if (!nextBranch) return;
    setForm((current) => (current.branch === nextBranch ? current : { ...current, branch: nextBranch }));
  }, [branchOptions, profile?.branch, role]);

  function updateField(field: keyof OrderFormState, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function updateItem(lineId: number, field: keyof ItemLine, value: string | number) {
    setItems((current) => current.map((item) => (item.lineId === lineId ? { ...item, [field]: value } : item)));
  }

  function partCategory(partNo: string) {
    const part = partCache[normalizePartNo(partNo)];
    return part?.cat1 || part?.cat2 || '-';
  }

  async function lookupMachine() {
    const normalized = normalizeMachineNo(form.machineNo);
    if (!normalized || form.orderFor === 'Stock') return;

    setMachineLookupLoading(true);
    setMachineStatus('Checking machine...');
    try {
      const machine = await getTestMachineByNo(normalized);
      updateField('machineNo', normalized);
      if (machine?.customer_name) {
        updateField('customerName', machine.customer_name);
        setMachineStatus(`Customer found: ${machine.customer_name}`);
      } else {
        updateField('customerName', '');
        setManualCustomerPrompt({ open: true, machineNo: normalized, customerName: '' });
        setMachineStatus('Machine not found in machine master. Enter customer name in the popup.');
      }
    } catch (error) {
      setMachineStatus(error instanceof Error ? error.message : 'Machine lookup failed.');
    } finally {
      setMachineLookupLoading(false);
    }
  }

  function applyManualCustomerName() {
    const customerName = manualCustomerPrompt.customerName.trim();
    if (!customerName) return setMessage('Customer name is required for new machine.');
    updateField('machineNo', manualCustomerPrompt.machineNo);
    updateField('customerName', customerName);
    setMachineStatus(`New machine ${manualCustomerPrompt.machineNo} will be saved to machine_master after order submit.`);
    setManualCustomerPrompt({ open: false, machineNo: '', customerName: '' });
  }

  async function refreshPreviousQty(lineId: number, partNo: string, branch = form.branch) {
    const normalized = normalizePartNo(partNo);
    if (!normalized || !branch) return;
    try {
      updateItem(lineId, 'previous30dQty', await getTestLast30QtyByBranchPart(branch, normalized, 30));
    } catch (error) {
      console.warn('Previous quantity lookup failed', error);
    }
  }

  function handlePartChange(lineId: number, value: string) {
    const normalized = normalizePartNo(value);
    setItems((current) => current.map((item) => (item.lineId === lineId ? { ...item, partNo: normalized, description: '', dnp: '', previous30dQty: 0 } : item)));
  }

  async function handlePartLookup(lineId: number, value: string) {
    const normalized = normalizePartNo(value);
    if (!normalized) return;

    const cachedPart = partCache[normalized];
    if (cachedPart) {
      setItems((current) => current.map((item) => (item.lineId === lineId && normalizePartNo(item.partNo) === normalized ? { ...item, description: cachedPart.description ?? '', dnp: cachedPart.dnp != null ? String(cachedPart.dnp) : '' } : item)));
      void refreshPreviousQty(lineId, normalized);
      return;
    }

    setPartLookupLineId(lineId);
    setMessage('');
    setItems((current) => current.map((item) => (item.lineId === lineId && normalizePartNo(item.partNo) === normalized ? { ...item, description: 'Searching part...', dnp: '', previous30dQty: 0 } : item)));
    try {
      const part = await lookupTestPartByNo(normalized);
      if (!part) {
        setItems((current) => current.map((item) => (item.lineId === lineId && normalizePartNo(item.partNo) === normalized ? { ...item, description: '', dnp: '', previous30dQty: 0 } : item)));
        setMessage(`Part not found in part_master: ${normalized}`);
        return;
      }

      setPartCache((current) => ({ ...current, [part.part_no]: part }));
      setItems((current) => current.map((item) => (item.lineId === lineId && normalizePartNo(item.partNo) === normalized ? { ...item, description: part.description ?? '', dnp: part.dnp != null ? String(part.dnp) : '' } : item)));
      void refreshPreviousQty(lineId, normalized);
    } catch (error) {
      setItems((current) => current.map((item) => (item.lineId === lineId && normalizePartNo(item.partNo) === normalized ? { ...item, description: '', dnp: '', previous30dQty: 0 } : item)));
      setMessage(error instanceof Error ? error.message : 'Part lookup failed.');
    } finally {
      setPartLookupLineId(null);
    }
  }

  async function handleBulkUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const result = await parseBulkPartsFile(file, bulkHasHeader);
      const nextItems: ItemLine[] = result.rows.map((row, index) => ({ lineId: Date.now() + index, partNo: row.partNo, description: row.description, dnp: String(row.dnp), qty: String(row.qty), previous30dQty: 0 }));
      if (!nextItems.length) return setMessage(`No valid item rows found. Detected part column ${result.detectedPartColumn}, quantity column ${result.detectedQtyColumn}, source rows ${result.totalSourceRows}, invalid rows ${result.failed}. Expected Material No and Billed Qty columns.`);

      setItems(nextItems);
      setPartCache((current) => {
        const next = { ...current };
        result.rows.forEach((row) => {
          if (!row.isUnknown) next[row.partNo] = { part_no: row.partNo, description: row.description, dnp: Number(row.dnp), cat1: null, cat2: null };
        });
        return next;
      });
      nextItems.forEach((item) => void refreshPreviousQty(item.lineId, item.partNo));
      const unknownNote = result.unknown ? ` Unknown in part master: ${result.unknown}. Review part numbers before creating order.` : '';
      setMessage(`Bulk upload complete. Added: ${result.success}, failed: ${result.failed}, merged duplicates: ${Math.max(0, result.merged)}. Detected part column ${result.detectedPartColumn}, qty column ${result.detectedQtyColumn}.${unknownNote}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Bulk upload failed.');
    }
  }

  function addItem() {
    setItems((current) => [...current, createDefaultItem()]);
  }

  function addSearchedPart() {
    const partNo = normalizePartNo(partSearch);
    if (!partNo || isFormBusy || partLookupLineId !== null) return;
    if (items.some(item => normalizePartNo(item.partNo) === partNo)) {
      setMessage(`Duplicate item not allowed: ${partNo}`);
      return;
    }
    const empty = items.find(item => !item.partNo.trim());
    const lineId = empty?.lineId ?? Math.max(Date.now(), ...items.map(item => item.lineId + 1));
    setItems(current => empty ? current.map(item => item.lineId === lineId ? { ...item, partNo, description: '', dnp: '', previous30dQty: 0 } : item) : [...current, { ...defaultItem, lineId, partNo }]);
    setPartSearch('');
    void handlePartLookup(lineId, partNo);
  }

  function removeItem(lineId: number) {
    setItems((current) => (current.length === 1 ? current : current.filter((item) => item.lineId !== lineId)));
  }

  function stopWithMessage(text: string) {
    setSubmitStarted(false);
    setMessage(text);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitStarted(true);
    setMessage('');
    setOrderSummary(null);
    const parsedItems = items.map((item) => ({ partNo: normalizePartNo(item.partNo), description: item.description.trim(), dnp: Number(item.dnp), qty: Number(item.qty), previous30dQty: item.previous30dQty || 0 }));
    const duplicatePart = parsedItems.find((item, index) => parsedItems.findIndex((candidate) => candidate.partNo === item.partNo) !== index);
    const invalidItem = parsedItems.find((item) => !item.partNo || item.description === 'Searching part...' || !item.description || !Number.isFinite(item.dnp) || !Number.isFinite(item.qty) || item.dnp < 0 || item.qty <= 0 || !Number.isInteger(item.qty));
    if (!form.branch || !form.orderType || !form.orderFor) return stopWithMessage('Please fill Order Type and Order For.');
    if (!form.approverId) return stopWithMessage('Please select approver.');
    if (form.orderType === 'VOR' && form.orderFor !== 'Customer') return stopWithMessage('VOR order must be for Customer.');
    if (form.orderFor === 'Customer' && (!form.machineNo || !form.customerName || !form.warrantyStatus)) return stopWithMessage('Customer order requires machine number, customer name, and machine type.');
    if (partLookupLineId !== null) return stopWithMessage('Please wait for part lookup to finish.');
    if (duplicatePart) return stopWithMessage(`Duplicate item not allowed: ${duplicatePart.partNo}`);
    if (invalidItem) return stopWithMessage('Each item must have valid master part, Qty, Description, and DNP. Qty must be a whole number above zero.');
    const payload = { ...(activeDiaryDraft ? { diaryLinks: activeDiaryDraft.links, diaryConversionKey: activeDiaryDraft.conversionKey } : {}), branch: form.branch, orderType: form.orderType, orderFor: form.orderFor, approverId: form.approverId, machineNo: form.orderFor === 'Stock' ? '' : normalizeMachineNo(form.machineNo), customerName: form.orderFor === 'Stock' ? '' : form.customerName, callId: form.callId, warrantyStatus: form.orderFor === 'Stock' ? 'NA' : form.warrantyStatus, items: parsedItems, comment: orderComment.trim() };
    window.setTimeout(() => mutation.mutate(payload), 0);
  }

  return (
    <PageCard eyebrow="Orders" title="New Order" description="Create branch order.">
      {activeDiaryDraft && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-bold text-blue-900">
        <span>Prepared from Parts Diary · {activeDiaryDraft.links.length} shortage(s). Review the quantities and complete all required order details.</span>
        <button type="button" className="rounded-lg border border-blue-200 bg-white px-3 py-2" onClick={() => navigate('/parts/diary')}>Back to Diary</button>
      </div>}
      <form onSubmit={handleSubmit} className="new-order-form space-y-3" aria-busy={isFormBusy}>
        <div className="new-order-upper grid gap-3 lg:grid-cols-2">
          <section className="new-order-panel rounded-xl border border-[#334155] bg-[#0b1020] p-3 shadow-sm shadow-black/10">
            <div className="new-order-section-head"><Settings aria-hidden="true" /><div><h2 className={sectionTitleClass}>Order Setup</h2></div></div>
            <div className="new-order-fields grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Order Type</label><div className="new-order-field"><Truck aria-hidden="true" />
                <select className={inputClass} value={form.orderType} onChange={(e) => { const value = e.target.value; updateField('orderType', value); if (value === 'VOR') updateField('orderFor', 'Customer'); }} disabled={isFormBusy}>
                  <option value="">Select Order Type</option>
                  <option>VOR</option>
                  <option>SOP</option>
                  <option>ZSPL</option>
                  <option>ZMAC</option>
                  <option>LUBES</option>
                </select></div>
              </div>
              <div>
                <label className={labelClass}>Order For</label><div className="new-order-field"><UserRound aria-hidden="true" />
                <select className={inputClass} value={form.orderFor} disabled={isFormBusy || form.orderType === 'VOR'} onChange={(e) => updateField('orderFor', e.target.value)}>
                  <option value="">Select Order For</option>
                  <option>Customer</option>
                  <option>Stock</option>
                </select></div>
              </div>
              <div>
                <label className={labelClass}>Employee Name</label><div className="new-order-field"><UserRound aria-hidden="true" />
                <input className={inputClass} value={profile?.fullName ?? ''} placeholder="Employee Name" readOnly /></div>
              </div>
              <div>
                <label className={labelClass}>Approved By</label><div className="new-order-field"><ShieldCheck aria-hidden="true" />
                <select className={inputClass} value={form.approverId} onChange={(e) => updateField('approverId', e.target.value)} disabled={isFormBusy}>
                  <option value="">Select Approver</option>
                  {approvers.map((approver) => <option key={approver.id} value={approver.id}>{approver.full_name} ({approver.role})</option>)}
                </select></div>
              </div>
            </div>
          </section>

          <section className="new-order-panel rounded-xl border border-[#334155] bg-[#0b1020] p-3 shadow-sm shadow-black/10">
            <div className="new-order-section-head"><Users aria-hidden="true" /><div><h2 className={sectionTitleClass}>Customer Details</h2></div></div>
            <div className="new-order-fields grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Machine Number</label><div className="new-order-field"><Settings aria-hidden="true" />
                <input className={inputClass} value={form.machineNo} placeholder="Enter Machine No" onBlur={() => void lookupMachine()} onChange={(e) => { updateField('machineNo', e.target.value); updateField('customerName', ''); setMachineStatus(''); }} disabled={isFormBusy || form.orderFor === 'Stock'} /></div>
              </div>
              <div>
                <label className={labelClass}>Customer Name</label><div className="new-order-field"><UserRound aria-hidden="true" />
                <input className={inputClass} value={form.customerName} placeholder="Auto-fetched" readOnly disabled={form.orderFor === 'Stock'} /></div>
              </div>
              <div>
                <label className={labelClass}>Machine Type</label><div className="new-order-field"><Truck aria-hidden="true" />
                <select className={inputClass} value={form.warrantyStatus} onChange={(e) => updateField('warrantyStatus', e.target.value)} disabled={isFormBusy || form.orderFor === 'Stock'}>
                  <option value="">U/W or B/W</option>
                  <option value="U/W">U/W</option>
                  <option value="B/W">B/W</option>
                </select></div>
              </div>
              <div>
                <label className={labelClass}>Call ID</label><div className="new-order-field"><Phone aria-hidden="true" />
                <input className={inputClass} value={form.callId} placeholder="Enter Call ID" onChange={(e) => updateField('callId', e.target.value)} disabled={isFormBusy} /></div>
              </div>
            </div>
            {machineStatus ? <p className="mt-2 truncate rounded-lg border border-[#263244] bg-[#111827] px-2 py-1 text-[11px] font-semibold text-[#c7d2df]">{machineStatus}</p> : null}
          </section>
        </div>

        <section className="new-order-panel new-order-builder rounded-xl border border-[#6b5b15] bg-[#0b1020] p-3 shadow-sm shadow-black/10">
          <div className="new-order-builder-head">
            <div className="new-order-section-head"><Wrench aria-hidden="true" /><div><h2 className={sectionTitleClass}>Parts Builder</h2></div></div>
            <div className="new-order-search"><Search aria-hidden="true" /><input aria-label="Search by part number" placeholder="Search Parts..." value={partSearch} disabled={isFormBusy || partLookupLineId !== null} onChange={e => setPartSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSearchedPart(); } }} /></div>
            <Button type="button" className="new-order-primary new-order-pulse" disabled={isFormBusy || partLookupLineId !== null} onClick={() => partSearch.trim() ? addSearchedPart() : addItem()}><Plus size={15} /> Add Part</Button>
          </div>
          <div className="new-order-table overflow-x-auto rounded-xl border border-[#334155] bg-[#111827]">
            <table className="w-full min-w-[850px] border-collapse text-xs">
              <thead className="bg-[#17202d] text-[10px] uppercase tracking-[0.08em] text-white">
                <tr>
                  <th className="px-2 py-2 text-left">Part</th>
                  <th className="px-2 py-2 text-left">Qty</th>
                  <th className="px-2 py-2 text-center">30D</th>
                  <th className="px-2 py-2 text-left">Description</th>
                  <th className="px-2 py-2 text-left">DNP</th>
                  <th className="px-2 py-2 text-left">Category</th>
                  <th className="px-2 py-2 text-left">Value</th>
                  <th className="px-2 py-2 text-center"> </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#263244]">
                {items.map((item) => {
                  const lineValue = Number(item.dnp || 0) * Number(item.qty || 0);
                  const isPartLoading = partLookupLineId === item.lineId;
                  return (
                    <tr key={item.lineId} className="align-middle">
                      <td className="px-2 py-1.5"><input className={tableInputClass} value={item.partNo} onBlur={() => void handlePartLookup(item.lineId, item.partNo)} onChange={(e) => handlePartChange(item.lineId, e.target.value)} disabled={isFormBusy || isPartLoading} placeholder="Part No + Tab" /></td>
                      <td className="px-2 py-1.5"><div className="new-order-qty"><input aria-label="Quantity" inputMode="numeric" className={tableInputClass} value={item.qty} onChange={(e) => updateItem(item.lineId, 'qty', e.target.value)} disabled={isFormBusy} /><div className="new-order-qty-arrows"><button type="button" aria-label="Increase quantity" disabled={isFormBusy} onClick={() => updateItem(item.lineId, 'qty', String(Math.max(0, Math.floor(Number(item.qty) || 0)) + 1))}><ChevronUp size={13} /></button><button type="button" aria-label="Decrease quantity" disabled={isFormBusy || Number(item.qty || 0) <= 1} onClick={() => updateItem(item.lineId, 'qty', String(Math.max(1, Math.floor(Number(item.qty) || 1) - 1)))}><ChevronDown size={13} /></button></div></div></td>
                      <td className="px-2 py-1.5 text-center font-black text-white">{item.previous30dQty}</td>
                      <td className="px-2 py-1.5"><input className={tableInputClass} value={item.description} placeholder="Auto-fetched after Tab" readOnly /></td>
                      <td className="px-2 py-1.5"><input className={tableInputClass} value={item.dnp} placeholder="Auto" readOnly /></td>
                      <td className="px-2 py-1.5 text-[#d8e3ee]">{partCategory(item.partNo)}</td>
                      <td className="px-2 py-1.5 font-black text-white">₹{lineValue.toFixed(2)}</td>
                      <td className="px-2 py-1.5 text-center"><button type="button" className="text-lg font-black leading-none text-[#ff5c5c]" onClick={() => removeItem(item.lineId)} disabled={isFormBusy} aria-label="Remove item"><Trash2 size={16} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>


          <div className="new-order-comment relative mt-3">
            <textarea
              id="initial-order-comment"
              aria-label="Optional order comment"
              className="block h-[46px] w-full resize-y rounded-md border border-[#cbd5e1] bg-[#f0f8fc] px-3 py-2 pr-14 text-[11px] font-medium leading-4 !text-[#0f172a] outline-none placeholder:text-[#94a3b8] focus:border-[#60a5fa] focus:ring-1 focus:ring-[#93c5fd]/40 disabled:cursor-not-allowed disabled:opacity-55"
              style={{ color: '#0f172a', backgroundColor: '#f0f8fc' }}
              rows={2}
              maxLength={2000}
              value={orderComment}
              onChange={(event) => setOrderComment(event.target.value)}
              disabled={isFormBusy}
              placeholder="Optional instructions for the approver or parts team..."
            />
            <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 right-2 text-[10px] font-medium !text-[#64748b]">{orderComment.length}/2000</span>
          </div>

          <div className="new-order-footer mt-3 flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" className="new-order-secondary new-order-pulse new-order-pulse-item" onClick={addItem} disabled={isFormBusy}><Plus size={15} /> Add Item</Button>
              <label className="new-order-secondary new-order-pulse new-order-pulse-upload inline-flex cursor-pointer items-center gap-2">
                <CloudUpload size={15} /> Bulk Parts Upload
                <input className="hidden" type="file" accept=".xlsx,.xls" onChange={handleBulkUpload} disabled={isFormBusy} />
              </label>
            </div>
            {isOrderSubmitting ? <ActionLoader variant="matrix" label="Creating order" /> : <p className="new-order-total">Total: ₹ <span>{totalValue.toFixed(2)}</span></p>}
            <Button type="submit" disabled={isFormBusy || partLookupLineId !== null} className="new-order-primary">{isOrderSubmitting ? <><ButtonLoader /> Creating...</> : <><Send size={15} /> Submit Order</>}</Button>
          </div>
        </section>
      </form>

      {machineLookupLoading ? (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[#020617]/70 px-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border border-[#82C8E5]/40 bg-[#0b1020] p-6 text-center shadow-[0_0_80px_rgba(130,200,229,0.24)]">
            <ActionLoader variant="scanner" label="Searching customer" />
            <p className="mt-4 text-xs font-semibold leading-5 text-[#c7d2df]">Please wait. The screen is locked while machine_master is being searched.</p>
          </div>
        </div>
      ) : null}

      {manualCustomerPrompt.open ? (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#020617]/75 px-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#263244] bg-[#111827] p-4 shadow-[0_0_60px_rgba(56,189,248,0.22)]">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#82C8E5]">Machine not found</p>
            <h2 className="mt-2 text-xl font-black text-white">Enter Customer Name</h2>
            <p className="mt-2 text-xs leading-5 text-[#c7d2df]">Machine No. <span className="font-black text-white">{manualCustomerPrompt.machineNo}</span> is not available in machine_master. Enter customer name manually. It will be saved to machine_master when the order is submitted.</p>
            <input className="mt-3 h-10 w-full rounded-xl border border-[#263244] bg-[#0b1020] px-3 text-sm font-semibold text-white outline-none focus:border-[#38bdf8]" value={manualCustomerPrompt.customerName} placeholder="Enter Customer Name" autoFocus onChange={(e) => setManualCustomerPrompt((current) => ({ ...current, customerName: e.target.value }))} />
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setManualCustomerPrompt({ open: false, machineNo: '', customerName: '' })}>Cancel</Button>
              <Button type="button" onClick={applyManualCustomerName}>Use Customer Name</Button>
            </div>
          </div>
        </div>
      ) : null}

      {orderSummary ? <OrderPlacedSummary {...orderSummary} onClose={() => setOrderSummary(null)} /> : null}
      <FeedbackModal message={message} onClose={() => setMessage('')} />
    </PageCard>
  );
}
