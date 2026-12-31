import { supabase } from '../lib/supabase';
import { ensureSalesEmployeeName } from './salesEmployee.service';

export type CreditDispatchRecord = {
  id: string;
  customer_id?: string | null;
  dispatch_no: string | null;
  branch: string;
  customer_name: string;
  customer_type: 'Major Account' | 'Retailer' | 'Customer' | 'PO';
  po_attachment_path?: string | null;
  po_number?: string | null;
  po_receipt_path?: string | null;
  po_accepted_at?: string | null;
  mobile_no: string;
  document_type: 'DC' | 'Tax Invoice' | 'PI';
  document_no: string | null;
  document_date: string;
  credit_amount: number;
  tentative_closure_days: 7 | 15 | 30;
  due_date: string;
  total_received_amount: number;
  balance_amount: number;
  approval_flow_version?: number;
  approval_status: 'Draft' | 'Pending Accounts Approval' | 'Pending Manager Approval' | 'Approved' | 'Rejected by Accounts' | 'Rejected by Manager' | 'Correction Requested by Accounts' | 'Correction Requested by Manager';
  recovery_status: 'Pending Payment' | 'Partial Payment' | 'Partial Payment - Overdue' | 'Payment Overdue' | 'Closed';
  remarks: string | null;
  rejection_reason?: string | null;
  correction_note?: string | null;
  customer_signature_path: string | null;
  issuer_signature_path: string | null;
  sales_employee_name: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  comment_count?: number;
};

export type CreditDispatchFormInput = {
  branch: string;
  customerName: string;
  customerType: CreditDispatchRecord['customer_type'];
  poFile?: File | null;
  poNumber?: string;
  existingPoAttachmentPath?: string | null;
  mobileNo: string;
  documentType: CreditDispatchRecord['document_type'];
  documentNo: string;
  documentDate: string;
  creditAmount: number;
  tentativeClosureDays: 7 | 15 | 30;
  remarks: string;
  salesEmployeeName?: string;
  customerSignatureDataUrl: string;
  issuerSignatureDataUrl: string;
};

export type CreditDispatchApprovalAction = 'Approved' | 'Rejected' | 'Correction Required';

export type CreditDispatchPaymentInput = {
  dispatchId: string;
  receivedAmount: number;
  receivedDate: string;
  paymentMode: 'Cash' | 'UPI' | 'Bank' | 'Cheque' | 'Adjustment' | 'Other';
  referenceNo?: string;
  remarks?: string;
};

function dataUrlToBlob(dataUrl: string) {
  const [meta, content] = dataUrl.split(',');
  const mime = meta.match(/data:(.*?);base64/)?.[1] ?? 'image/png';
  const binary = atob(content);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mime });
}

async function uploadSignature(dataUrl: string, type: 'customer' | 'issuer') {
  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user.id ?? 'unknown-user';
  const path = `${userId}/${Date.now()}-${type}-signature.png`;
  const blob = dataUrlToBlob(dataUrl);

  const { error } = await supabase.storage.from('credit-dispatch-signatures').upload(path, blob, {
    contentType: 'image/png',
    upsert: false,
  });

  if (error) throw error;
  return path;
}

export async function uploadCreditDispatchPoFile(file: File) {
  const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type) || file.size > 10 * 1024 * 1024 || file.size === 0) throw new Error('Select a PDF or image under 10 MB.');
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) throw new Error('Sign in to upload a PO document.');
  const extension = file.type === 'application/pdf' ? 'pdf' : file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${userData.user.id}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from('credit-dispatch-po').upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function acceptCreditDispatchPo(dispatchId: string, receipt: File) {
  const path = await uploadCreditDispatchPoFile(receipt);
  const { error } = await supabase.rpc('portal_accept_credit_dispatch_po', { p_dispatch_id: dispatchId, p_receipt_path: path });
  if (error) throw error;
}

async function addEvent(dispatchId: string, eventType: string, eventNote?: string) {
  const { error } = await supabase.from('portal_credit_dispatch_events').insert({
    dispatch_id: dispatchId,
    event_type: eventType,
    event_note: eventNote?.trim() || null,
  });
  if (error) throw error;
}

export function deriveCreditDispatchRecoveryStatus(row: CreditDispatchRecord): CreditDispatchRecord['recovery_status'] {
  const balance = Number(row.balance_amount ?? 0);
  const received = Number(row.total_received_amount ?? 0);
  const credit = Number(row.credit_amount ?? 0);
  if (balance <= 0 || (credit > 0 && received >= credit)) return 'Closed';
  const isPastDue = Boolean(row.due_date) && row.due_date < new Date().toISOString().slice(0, 10);
  if (received > 0 && isPastDue) return 'Partial Payment - Overdue';
  if (received > 0) return 'Partial Payment';
  if (isPastDue) return 'Payment Overdue';
  return 'Pending Payment';
}

function withDerivedRecoveryStatus(row: CreditDispatchRecord): CreditDispatchRecord {
  if (row.approval_status !== 'Approved') return row;
  const derived = deriveCreditDispatchRecoveryStatus(row);
  return derived === row.recovery_status ? row : { ...row, recovery_status: derived };
}

function validateRequestInput(input: CreditDispatchFormInput) {
  if (input.customerType === 'PO' && !input.poNumber?.trim()) throw new Error('PO Number is required.');
  if (input.customerType === 'PO' && !input.poFile && !input.existingPoAttachmentPath) throw new Error('Attach PO is mandatory for PO customer type.');
  if (!input.customerName.trim()) throw new Error('Customer name is required.');
  if (!/^\d{10}$/.test(input.mobileNo.trim())) throw new Error('Enter a valid 10 digit mobile number.');
  if (!input.documentNo.trim()) throw new Error('Document no. is required.');
  if (!input.documentDate) throw new Error('Document date is required.');
  if (!input.creditAmount || input.creditAmount <= 0) throw new Error('Credit amount must be greater than zero.');
  if (!(input.salesEmployeeName ?? '').trim()) throw new Error('Sales employee name is required.');
  if (!input.customerSignatureDataUrl) throw new Error('Customer signature is required.');
  if (!input.issuerSignatureDataUrl) throw new Error('Issuing official signature is required.');
}

export async function getCreditDispatches() {
  // Fetch every RLS-visible dispatch, not just the newest 300.
  const pageSize = 500;
  const all: CreditDispatchRecord[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('portal_credit_dispatches')
      .select('*')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const page = (data ?? []) as CreditDispatchRecord[];
    all.push(...page);
    if (page.length < pageSize) break;
  }
  const rows = all.map(withDerivedRecoveryStatus);
  // Keep existing comment badges working without exceeding PostgREST IN limits.
  const commentCounts = new Map<string, number>();
  for (let start = 0; start < rows.length; start += 150) {
    const ids = rows.slice(start, start + 150).map((row) => row.id);
    const { data: events, error } = await supabase
      .from('portal_credit_dispatch_events')
      .select('dispatch_id')
      .eq('event_type', 'Comment')
      .in('dispatch_id', ids);
    if (error) {
      console.warn('Credit Dispatch comment count lookup failed.', error.message);
      break;
    }
    for (const event of events ?? []) {
      const id = String(event.dispatch_id ?? '');
      commentCounts.set(id, (commentCounts.get(id) ?? 0) + 1);
    }
  }
  return rows.map((row) => ({ ...row, comment_count: commentCounts.get(row.id) ?? 0 }));
}

export async function getCreditDispatchById(dispatchId: string) {
  const { data, error } = await supabase
    .from('portal_credit_dispatches')
    .select('*')
    .eq('id', dispatchId)
    .single();
  if (error) throw error;
  return withDerivedRecoveryStatus(data as CreditDispatchRecord);
}

function normalizeBranch(value: string | null | undefined) {
  return String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export async function resubmitCorrectedCreditDispatch(dispatchId: string, input: CreditDispatchFormInput, loggedInBranch: string) {
  validateRequestInput(input);
  const current = await getCreditDispatchById(dispatchId);
  if (!['Correction Requested by Accounts', 'Correction Requested by Manager'].includes(current.approval_status)) throw new Error('This request is no longer awaiting correction.');
  if (normalizeBranch(current.branch) !== normalizeBranch(loggedInBranch)) throw new Error('This request belongs to another branch.');

  const salesEmployeeName = await ensureSalesEmployeeName(input.salesEmployeeName ?? '');
  const poAttachmentPath = input.customerType === 'PO' && input.poFile ? await uploadCreditDispatchPoFile(input.poFile) : input.customerType === 'PO' ? current.po_attachment_path : null;
  const customerSignaturePath = await uploadSignature(input.customerSignatureDataUrl, 'customer');
  const issuerSignaturePath = await uploadSignature(input.issuerSignatureDataUrl, 'issuer');
  const nowIso = new Date().toISOString();
  const dueDate = calculateDueDate(input.documentDate, input.tentativeClosureDays);

  const { data, error } = await supabase
    .from('portal_credit_dispatches')
    .update({
      customer_name: input.customerName.trim(),
      customer_type: input.customerType,
      po_attachment_path: poAttachmentPath,
      po_number: input.customerType === 'PO' ? input.poNumber?.trim().toUpperCase() : null,
      mobile_no: input.mobileNo.trim(),
      document_type: input.documentType,
      document_no: input.documentNo.trim(),
      document_date: input.documentDate,
      credit_amount: input.creditAmount,
      tentative_closure_days: input.tentativeClosureDays,
      due_date: dueDate,
      remarks: input.remarks.trim() || null,
      sales_employee_name: salesEmployeeName,
      customer_signature_path: customerSignaturePath,
      issuer_signature_path: issuerSignaturePath,
      customer_signed_at: nowIso,
      issuer_signed_at: nowIso,
      approval_status: current.approval_flow_version === 2 ? 'Pending Manager Approval' : 'Pending Accounts Approval',
      correction_note: null,
      rejection_reason: null,
      approved_by: null,
      approved_at: null,
      updated_at: nowIso,
    })
    .eq('id', dispatchId)
    .in('approval_status', ['Correction Requested by Accounts', 'Correction Requested by Manager'])
    .eq('branch', current.branch)
    .select('*')
    .single();

  if (error) throw error;
  await addEvent(dispatchId, `Corrected and Resubmitted to ${current.approval_flow_version === 2 ? 'Manager' : 'Accounts'}`, `Branch corrected the complete request and resubmitted it for ${current.approval_flow_version === 2 ? 'Manager' : 'Accounts'} approval.`);
  return data as CreditDispatchRecord;
}

export async function createCreditDispatch(input: CreditDispatchFormInput) {
  validateRequestInput(input);
  const salesEmployeeName = await ensureSalesEmployeeName(input.salesEmployeeName ?? '');
  const poAttachmentPath = input.customerType === 'PO' && input.poFile ? await uploadCreditDispatchPoFile(input.poFile) : null;
  const customerSignaturePath = await uploadSignature(input.customerSignatureDataUrl, 'customer');
  const issuerSignaturePath = await uploadSignature(input.issuerSignatureDataUrl, 'issuer');
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase
    .from('portal_credit_dispatches')
    .insert({
      branch: input.branch,
      customer_name: input.customerName.trim(),
      customer_type: input.customerType,
      po_attachment_path: poAttachmentPath,
      po_number: input.customerType === 'PO' ? input.poNumber?.trim().toUpperCase() : null,
      mobile_no: input.mobileNo.trim(),
      document_type: input.documentType,
      document_no: input.documentNo.trim(),
      document_date: input.documentDate,
      credit_amount: input.creditAmount,
      tentative_closure_days: input.tentativeClosureDays,
      due_date: new Date(new Date(input.documentDate).getTime() + input.tentativeClosureDays * 86400000).toISOString().slice(0, 10),
      approval_status: 'Pending Manager Approval',
      remarks: input.remarks.trim() || null,
      sales_employee_name: salesEmployeeName,
      customer_signature_path: customerSignaturePath,
      issuer_signature_path: issuerSignaturePath,
      customer_signed_at: nowIso,
      issuer_signed_at: nowIso,
    })
    .select('*')
    .single();

  if (error) throw error;
  await addEvent(data.id, 'Submitted for Manager Approval', 'Credit dispatch request submitted digitally with customer and issuer signatures for Manager approval.');
  return data as CreditDispatchRecord;
}

export async function updateCreditDispatchApproval(dispatchId: string, action: CreditDispatchApprovalAction, note: string, _approverProfileId?: string) {
  const { error } = await supabase.rpc('portal_review_credit_dispatch', {
    p_dispatch_id: dispatchId,
    p_action: action,
    p_note: note.trim() || null,
  });
  if (error) throw error;
}

export async function addCreditDispatchPayment(input: CreditDispatchPaymentInput) {
  const amount = Number(input.receivedAmount ?? 0);
  if (!amount || amount <= 0) throw new Error('Enter a valid received amount.');
  if (!input.receivedDate) throw new Error('Received date is required.');

  const { data: dispatch, error: readError } = await supabase
    .from('portal_credit_dispatches')
    .select('*')
    .eq('id', input.dispatchId)
    .single();

  if (readError) throw readError;
  const record = withDerivedRecoveryStatus(dispatch as CreditDispatchRecord);
  if (!['Approved', 'Pending Accounts Approval'].includes(record.approval_status)) throw new Error('Payment is available only for Pending Accounts Approval or approved requests.');
  if (record.recovery_status === 'Closed') throw new Error('This request is already closed.');
  if (amount > Number(record.balance_amount ?? 0)) throw new Error('Received amount cannot be greater than balance amount.');

  const { error } = await supabase.from('portal_credit_dispatch_payments').insert({
    dispatch_id: input.dispatchId,
    received_amount: amount,
    received_date: input.receivedDate,
    payment_mode: input.paymentMode,
    reference_no: input.referenceNo?.trim() || null,
    remarks: input.remarks?.trim() || null,
  });

  if (error) throw error;
  await addEvent(input.dispatchId, 'Payment Added', `${formatMoney(amount)} received on ${input.receivedDate}. ${input.remarks ?? ''}`);
}

export function formatMoney(value: number | null | undefined) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(value ?? 0));
}

export function calculateDueDate(documentDate: string, days: number) {
  if (!documentDate) return '';
  return new Date(new Date(documentDate).getTime() + days * 86400000).toISOString().slice(0, 10);
}
