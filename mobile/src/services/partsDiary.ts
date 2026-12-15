import { supabase } from '@/lib/supabase';
import { normalizePartNo, type PartLookup } from '@/services/newOrder';

export type DiaryStock = {
  jabalpur: {qty:number;reportDate:string;reported:boolean}|null;
  totalQty:number;branchCount:number;datesDiffer:boolean;
  pendingQty:number;transitQty:number;
  pipelineBranches:Array<{branch:string;pendingQty:number;transitQty:number}>;
  branches:Array<{branch:string;reportDate:string;qty:number;reported:boolean}>;
};
async function diaryPartAction<T>(body:Record<string,unknown>):Promise<T> {
 const {data,error}=await supabase.functions.invoke('diary-part-action',{body});
 if(error) throw new Error(error.message || 'Part lookup unavailable.');
 if(data?.ok===false||data?.error)throw new Error(String(data?.error||'Part lookup failed.'));
 return data as T;
}
export async function suggestDiaryParts(query:string):Promise<PartLookup[]> {
 const term=normalizePartNo(query);
 if(term.length<2) return [];
 const response=await diaryPartAction<{suggestions:PartLookup[]}>({action:'suggest',query:term});
 return response.suggestions||[];
}
export async function lookupDiaryPart(partNo:string,branch?:string):Promise<{part:PartLookup|null;stock:DiaryStock|null}> {
 const response=await diaryPartAction<{part:PartLookup|null;stock:DiaryStock|null}>({action:'lookup',partNo:normalizePartNo(partNo),branch});
 return {part:response.part||null,stock:response.stock||null};
}

export const JABALPUR_DIARY_BRANCHES=['JABALPUR_BHL','JABALPUR_HL','JABALPUR_PARTS','WARRANTY'] as const;
export function diaryGroup(branch:string) {return /^(?:JABALPUR(?:_BHL|_HL|_PARTS)?|WARRANTY)$/i.test(branch.trim().replace(/\s+/g,'_'))?'JABALPUR':branch;}
export function diaryLabel(branch:string) {return diaryGroup(branch)==='JABALPUR'?'Jabalpur':branch.replace(/_/g,' ');}

export type DiaryItem = {
  id: string; branch: string; entry_date: string; part_no: string; description: string; dnp: number;
  requirement_for: 'Stock' | 'Customer'; customer_name: string | null; machine_no: string | null;
  shortage_qty: number; resolved_qty: number; converted_qty: number; unresolved_qty: number;
  remarks: string; created_by: string; entered_by_name?: string; created_at: string; cancelled_at: string | null;
};
export type DiaryDraft = {
  branch: string; orderFor: 'Stock' | 'Customer'; customerName: string; machineNo: string;
  links: { id: string; partNo: string; qty: number }[];
  items: { partNo: string; description: string; dnp: number; qty: number }[];
  conversionKey: string;
};

let pendingDraft: DiaryDraft | null = null;
export function storeDiaryDraft(draft: DiaryDraft) { pendingDraft = draft; }
export function getDiaryDraft() { return pendingDraft; }
export function clearDiaryDraft() { pendingDraft = null; }

// Unique retry key is used only for duplicate request prevention, not authentication.
function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (value) => {
    const digit = Math.floor(Math.random() * 16);
    return (value === 'x' ? digit : (digit & 3) | 8).toString(16);
  });
}
export function diaryToday() {
  // India has a fixed UTC+05:30 offset. ISO output is stable in Hermes and
  // matches the database's Asia/Kolkata DATE column (YYYY-MM-DD).
  return new Date(Date.now()+330*60*1000).toISOString().slice(0,10);
}
export async function getDiary(branch: string): Promise<DiaryItem[]> {
  let request = supabase.from('portal_parts_diary_status')
    .select('id,branch,entry_date,part_no,description,dnp,requirement_for,customer_name,machine_no,shortage_qty,resolved_qty,converted_qty,unresolved_qty,remarks,created_by,created_at,cancelled_at')
    .order('created_at', { ascending: false }).limit(1000);
  if (branch) request=diaryGroup(branch)==='JABALPUR'?request.in('branch',[...JABALPUR_DIARY_BRANCHES]):request.eq('branch',branch);
  const {data,error}=await request;
  if (error) throw error;
  const items=(data || []) as DiaryItem[];
  if(!items.length) return items;
  const profileIds=[...new Set(items.map(item=>item.created_by).filter(Boolean))];
  const profiles=await supabase.from('portal_profiles').select('id,full_name,legacy_name').in('id',profileIds);
  if(profiles.error) return items;
  const names=new Map<string,string>((profiles.data||[]).map(p=>[p.id,p.full_name?.trim()||p.legacy_name?.trim()||'Unknown user']));
  return items.map(item=>({...item,entered_by_name:names.get(item.created_by)||'Unknown user'}));
}
export async function getDiaryEntryBranches(): Promise<string[]> {
  const {data,error} = await supabase.from('portal_profiles').select('branch')
    .eq('is_active',true).limit(1000);
  if(error) throw new Error('Branch list could not be loaded. Please retry.');
  return [...new Set((data||[]).map(row=>String(row.branch||'').trim())
    .filter(branch=>!!branch && !['ALL_BRANCHES','UNASSIGNED'].includes(branch.toUpperCase())))]
    .sort((a,b)=>a.localeCompare(b));
}

export async function addShortage(input: { branch: string; profileId: string; partNo: string;
  requirementFor: 'Stock'|'Customer'; qty: number; customer: string; machine: string; remarks: string; }) {
  if (!Number.isSafeInteger(input.qty) || input.qty < 1) throw new Error('Physical shortage must be a whole number above zero.');
  if (input.requirementFor === 'Customer' && !input.customer.trim()) throw new Error('Customer name is required.');
  if (!input.branch.trim() || ['ALL_BRANCHES','UNASSIGNED'].includes(input.branch.toUpperCase())) throw new Error('Select a valid branch for this diary entry.');
  const {part} = await lookupDiaryPart(input.partNo,input.branch);
  if (!part?.description || part.dnp == null) throw new Error('Part number was not found in Part Master.');
  const { error } = await supabase.from('portal_parts_diary_items').insert({
    branch: input.branch, part_no: normalizePartNo(input.partNo), description: part.description, dnp: part.dnp,
    requirement_for: input.requirementFor, shortage_qty: input.qty,
    customer_name: input.requirementFor === 'Stock' ? null : input.customer.trim(),
    machine_no: input.requirementFor === 'Stock' ? null : input.machine.trim().toUpperCase() || null,
    remarks: input.remarks.trim(), created_by: input.profileId,
  });
  if (error) throw error;
}
export async function editShortage(id: string, qty: number, remarks: string, cancelled = false) {
  const { error } = await supabase.rpc('portal_diary_update', {
    p_id: id, p_shortage: qty, p_remarks: remarks, p_cancel: cancelled,
  });
  if (error) throw error;
}
export function makeDraft(branch: string, entries: DiaryItem[], quantities: Record<string,string>): DiaryDraft {
  if (!entries.length) throw new Error('Select shortage entries to convert.');
  const first = entries[0];
  if (entries.some((item) => diaryGroup(item.branch)!==diaryGroup(first.branch)||item.requirement_for !== first.requirement_for ||
    (first.requirement_for === 'Customer' && (item.customer_name !== first.customer_name || item.machine_no !== first.machine_no)))) {
    throw new Error('Create separate orders for Stock and each customer/machine.');
  }
  const parts = new Map<string, DiaryDraft['items'][number]>();
  const links: DiaryDraft['links'] = [];
  for (const item of entries) {
    const qty = Number(quantities[item.id] || item.unresolved_qty);
    if (!Number.isSafeInteger(qty) || qty <= 0) throw new Error('Enter a valid Order Qty.');
    const amount = Math.min(qty, item.unresolved_qty);
    if (amount < 1) throw new Error('Shortage is already covered. Refresh diary.');
    links.push({ id: item.id, partNo: item.part_no, qty: amount });
    const prior = parts.get(item.part_no);
    if (prior) prior.qty += qty;
    else parts.set(item.part_no, { partNo: item.part_no, description: item.description, dnp: Number(item.dnp), qty });
  }
  return { branch, orderFor: first.requirement_for, customerName: first.customer_name || '',
    machineNo: first.machine_no || '', links, items: [...parts.values()], conversionKey: uuid() };
}
