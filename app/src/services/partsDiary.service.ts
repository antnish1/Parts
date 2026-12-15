import { supabase } from '../lib/supabase';
import type { TestPart } from './testPart.service';

export type DiaryStock = {
 jabalpur: {qty:number;reportDate:string;reported:boolean} | null;
 totalQty:number;branchCount:number;datesDiffer:boolean;
 pendingQty:number;transitQty:number;
 pipelineBranches:Array<{branch:string;pendingQty:number;transitQty:number}>;
 branches:Array<{branch:string;reportDate:string;qty:number;reported:boolean}>;
};
async function diaryPartAction<T>(body:Record<string,unknown>):Promise<T> {
 const {data,error}=await supabase.functions.invoke('diary-part-action',{body});
 if(error) throw new Error(error.message || 'Part lookup temporarily unavailable.');
 if(data?.ok===false || data?.error) throw new Error(String(data?.error || 'Part lookup failed.'));
 return data as T;
}
export async function suggestDiaryParts(query:string):Promise<TestPart[]> {
 const term=normalizeDiaryPart(query);
 if(term.length<2) return [];
 const result=await diaryPartAction<{suggestions:TestPart[]}>({action:'suggest',query:term});
 return result.suggestions ?? [];
}
export async function lookupDiaryPart(partNo:string,branch?:string):Promise<{part:TestPart|null;stock:DiaryStock|null}> {
 const result=await diaryPartAction<{part:TestPart|null;stock:DiaryStock|null}>({action:'lookup',partNo:normalizeDiaryPart(partNo),branch});
 return {part:result.part||null,stock:result.stock||null};
}

export const JABALPUR_DIARY_BRANCHES=['JABALPUR_BHL','JABALPUR_HL','JABALPUR_PARTS','WARRANTY'] as const;
export function diaryGroup(branch:string) { return /^(?:JABALPUR(?:_BHL|_HL|_PARTS)?|WARRANTY)$/i.test(branch.trim().replace(/\s+/g,'_')) ? 'JABALPUR' : branch; }
export function diaryLabel(branch:string) { return diaryGroup(branch)==='JABALPUR'?'Jabalpur':branch.replace(/_/g,' '); }

export type DiaryItem = {
  id: string;
  branch: string;
  entry_date: string;
  part_no: string;
  description: string;
  dnp: number;
  requirement_for: 'Stock' | 'Customer';
  customer_name: string | null;
  machine_no: string | null;
  shortage_qty: number;
  resolved_qty: number;
  converted_qty: number;
  unresolved_qty: number;
  remarks: string;
  created_by: string;
  entered_by_name?: string;
  created_at: string;
  cancelled_at: string | null;
};

export type DiaryOrderLink = { id: string; partNo: string; qty: number };
export type DiaryOrderDraft = {
  branch: string;
  orderFor: 'Stock' | 'Customer';
  customerName: string;
  machineNo: string;
  links: DiaryOrderLink[];
  items: Array<{ partNo: string; description: string; dnp: number; qty: number }>;
  conversionKey: string;
};

export function normalizeDiaryPart(value: string) {
  return value.replace(/\s+/g, '').trim().toUpperCase();
}

export function diaryToday() {
  // ISO date for the branch's business day, not the browser's device timezone.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

export async function getDiaryItems(branch: string): Promise<DiaryItem[]> {
  let request = supabase.from('portal_parts_diary_status')
    .select('id,branch,entry_date,part_no,description,dnp,requirement_for,customer_name,machine_no,shortage_qty,resolved_qty,converted_qty,unresolved_qty,remarks,created_by,created_at,cancelled_at')
    .order('created_at', { ascending: false }).limit(1000);
  if (diaryGroup(branch)==='JABALPUR') request = request.in('branch', [...JABALPUR_DIARY_BRANCHES]);
  else if (branch) request = request.eq('branch', branch);
  const { data, error } = await request;
  if (error) throw error;
  const items = (data || []) as DiaryItem[];
  if (!items.length) return items;
  const ids = [...new Set(items.map(row => row.created_by).filter(Boolean))];
  const {data: people, error: peopleError} = await supabase
    .from('portal_profiles').select('id,full_name,legacy_name').in('id', ids);
  // Keep diary usable if profile lookup is temporarily unavailable.
  if (peopleError) return items;
  const names = new Map((people || []).map(person => [
    person.id, person.full_name?.trim() || person.legacy_name?.trim() || 'Unknown user',
  ]));
  return items.map(row => ({...row, entered_by_name:names.get(row.created_by) || 'Unknown user'}));
}

export async function addDiaryShortage(input: {
  branch: string; profileId: string; partNo: string; requirementFor: 'Stock' | 'Customer';
  shortageQty: number; customerName?: string; machineNo?: string; remarks?: string;
}) {
  const partNo = normalizeDiaryPart(input.partNo);
  const {part} = await lookupDiaryPart(partNo);
  if (!part?.description || part.dnp == null) throw new Error('Part not found in Part Master. Please verify the part number.');
  if (!Number.isSafeInteger(input.shortageQty) || input.shortageQty < 1) throw new Error('Physical shortage must be a whole number greater than zero.');
  if (input.requirementFor === 'Customer' && !input.customerName?.trim()) throw new Error('Customer name is required.');
  const { error } = await supabase.from('portal_parts_diary_items').insert({
    branch: input.branch, part_no: partNo, description: part.description, dnp: part.dnp,
    requirement_for: input.requirementFor, shortage_qty: input.shortageQty,
    customer_name: input.requirementFor === 'Customer' ? input.customerName?.trim() : null,
    machine_no: input.requirementFor === 'Customer' ? input.machineNo?.trim().toUpperCase() || null : null,
    remarks: input.remarks?.trim() || '', created_by: input.profileId,
  });
  if (error) throw error;
}

export async function updateDiaryShortage(id: string, shortage: number, remarks: string, cancelled = false) {
  const { error } = await supabase.rpc('portal_diary_update', {
    p_id: id, p_shortage: shortage, p_remarks: remarks, p_cancel: cancelled,
  });
  if (error) throw error;
}

export function makeDiaryDraft(branch: string, entries: DiaryItem[], quantities: Record<string, number>): DiaryOrderDraft {
  if (!entries.length) throw new Error('Select at least one shortage.');
  const first = entries[0];
  if (entries.some((entry) => diaryGroup(entry.branch) !== diaryGroup(first.branch) || entry.requirement_for !== first.requirement_for ||
    (first.requirement_for === 'Customer' && (entry.customer_name !== first.customer_name || entry.machine_no !== first.machine_no)))) {
    throw new Error('Create separate orders for Stock and each customer/machine combination.');
  }
  const items = new Map<string, DiaryOrderDraft['items'][number]>();
  const links: DiaryOrderLink[] = [];
  for (const entry of entries) {
    const requested = quantities[entry.id];
    if (!Number.isSafeInteger(requested) || requested < 1) throw new Error('Enter a valid positive Order Qty for each selected part.');
    const allocated = Math.min(requested, entry.unresolved_qty);
    if (allocated <= 0) throw new Error('One selected shortage has already been covered. Refresh the diary.');
    links.push({ id: entry.id, partNo: entry.part_no, qty: allocated });
    const existing = items.get(entry.part_no);
    if (existing) existing.qty += requested;
    else items.set(entry.part_no, { partNo: entry.part_no, description: entry.description, dnp: Number(entry.dnp), qty: requested });
  }
  return { branch, orderFor: first.requirement_for, customerName: first.customer_name || '', machineNo: first.machine_no || '',
    links, items: [...items.values()], conversionKey: crypto.randomUUID() };
}
