import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const fail = (message: string, code = 'ORDER_CREATE_VALIDATION') => json({ ok: false, error: message, code });
const clean = (value: unknown) => String(value ?? '').trim();
const normalizePart = (value: unknown) => clean(value).replace(/\s+/g, '').toUpperCase();
const normalizeMachine = (value: unknown) => clean(value).replace(/\s+/g, '').toUpperCase();

const MACHINE_COLUMN_CANDIDATES = ['machine_no', 'machine_number', 'machine', 'machine no', 'machine no.', 'machine number', 'Machine No', 'Machine No.', 'Machine Number', 'MACHINE_NO'];
const CUSTOMER_COLUMN_CANDIDATES = ['customer_name', 'customername', 'customer', 'customer name', 'Customer Name', 'Customer', 'party_name', 'partyname', 'name'];
const INSERT_MACHINE_COLUMNS = ['machine_no', 'machine_number', 'Machine No', 'Machine No.', 'Machine Number'];
const INSERT_CUSTOMER_COLUMNS = ['customer_name', 'customername', 'customer', 'Customer Name', 'party_name', 'name'];

type MachineMasterSaveResult = { saved: boolean; warning?: string };

function errorMessage(error: unknown) {
  if (!error) return '';
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && 'message' in error) return String((error as { message?: unknown }).message ?? '');
  return String(error);
}

async function resolveBranch(adminClient: ReturnType<typeof createClient>, value: string) {
  const { data, error } = await adminClient.rpc('resolve_portal_branch', { value });
  if (error) throw error;
  return clean(data);
}

function uniqueInsertPayloads(machineNo: string, customerName: string) {
  const seen = new Set<string>();
  const payloads: Record<string, string>[] = [];

  for (const machineColumn of INSERT_MACHINE_COLUMNS) {
    for (const customerColumn of INSERT_CUSTOMER_COLUMNS) {
      const payload = { [machineColumn]: machineNo, [customerColumn]: customerName };
      const key = JSON.stringify(payload);
      if (!seen.has(key)) {
        seen.add(key);
        payloads.push(payload);
      }
    }
  }

  return payloads;
}

async function machineExists(adminClient: ReturnType<typeof createClient>, machineNo: string) {
  for (const column of MACHINE_COLUMN_CANDIDATES) {
    const { data, error } = await adminClient
      .from('machine_master')
      .select(column)
      .eq(column, machineNo)
      .limit(1);

    if (!error && data?.length) return true;
  }

  return false;
}

async function saveMissingMachine(adminClient: ReturnType<typeof createClient>, machineNo: string, customerName: string): Promise<MachineMasterSaveResult> {
  if (!machineNo || !customerName) return { saved: false };

  try {
    if (await machineExists(adminClient, machineNo)) return { saved: false };
  } catch (error) {
    console.warn('machine_master lookup skipped before order creation:', errorMessage(error));
  }

  const insertErrors: string[] = [];
  for (const payload of uniqueInsertPayloads(machineNo, customerName)) {
    const { error } = await adminClient.from('machine_master').insert(payload);
    if (!error) return { saved: true };

    const message = errorMessage(error);
    if (message) insertErrors.push(message);
  }

  const warning = insertErrors[0] || 'machine_master insert was skipped because no compatible column mapping worked.';
  console.warn('Order will be created, but missing machine was not saved to machine_master:', warning);
  return { saved: false, warning };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
  const adminClient = createClient(supabaseUrl, serviceKey);

  const { data: userData } = await userClient.auth.getUser();
  if (!userData.user) return fail('Unauthorized. Please logout and login again.', 'UNAUTHORIZED');
  const { data: profile, error: profileError } = await adminClient
    .from('portal_profiles')
    .select('id,full_name,branch,role,is_active')
    .eq('auth_user_id', userData.user.id)
    .maybeSingle();
  if (profileError) return fail(profileError.message, 'PROFILE_LOOKUP_FAILED');
  if (!profile) return fail('No active profile is linked with this login. Please check portal_profiles.auth_user_id.', 'PROFILE_NOT_LINKED');
  if (!profile.is_active) return fail('Only active users can create orders. Please activate this profile in Developer Workspace.', 'PROFILE_INACTIVE');
  if (!['branch', 'admin', 'super', 'manager', 'director', 'developer'].includes(profile.role)) return fail('Role cannot create orders', 'ROLE_NOT_ALLOWED');

  const body = await req.json().catch(() => ({}));
  const branch = clean(body.branch);
  const orderType = clean(body.orderType).toUpperCase();
  const orderFor = clean(body.orderFor) || 'Customer';
  const approverId = clean(body.approverId);
  const machineNo = normalizeMachine(body.machineNo);
  const customerName = clean(body.customerName);
  const callId = clean(body.callId);
  const warrantyStatus = clean(body.warrantyStatus) || (orderFor === 'Stock' ? 'NA' : 'UW');
  const initialComment = clean(body.comment).replace(/\s+/g, ' ');
  const items = Array.isArray(body.items) ? body.items : [];
  const diaryLinks = Array.isArray(body.diaryLinks) ? body.diaryLinks : null;
  const diaryConversionKey = clean(body.diaryConversionKey);
  if ((diaryLinks !== null) !== Boolean(diaryConversionKey)) return fail('Diary order requires both selected items and an idempotency key', 'DIARY_INVALID');

  if (!branch || !orderType || !orderFor) return fail('Branch, order type and order for are required');
  if (initialComment.length > 2000) return fail('Order comment must be 2000 characters or fewer.', 'COMMENT_TOO_LONG');

  let canonicalBranch = '';
  let profileBranch = '';
  try {
    canonicalBranch = await resolveBranch(adminClient, branch);
    profileBranch = await resolveBranch(adminClient, profile.branch ?? '');
  } catch (error) {
    return fail(errorMessage(error) || 'Branch mapping lookup failed', 'BRANCH_MAPPING_FAILED');
  }

  if (!canonicalBranch) return fail(`Selected branch is not mapped in portal_branches: ${branch}`, 'BRANCH_NOT_MAPPED');
  if (profile.role === 'branch' && (!profileBranch || canonicalBranch !== profileBranch)) {
    return fail(`Branch user can create orders only for own branch. Login branch: ${profile.branch || 'Unassigned'}, selected branch: ${branch}`, 'BRANCH_MISMATCH');
  }

  if (!approverId) return fail('Approver is required', 'APPROVER_REQUIRED');
  const { data: approver, error: approverError } = await adminClient
    .from('portal_profiles')
    .select('id, full_name, role, is_active')
    .eq('id', approverId)
    .maybeSingle();
  if (approverError) return fail(approverError.message, 'APPROVER_LOOKUP_FAILED');
  if (!approver?.is_active || !['super', 'manager', 'director'].includes(approver.role)) return fail('Please select an active super, manager or director approver.', 'APPROVER_INVALID');

  if (orderType === 'VOR' && orderFor !== 'Customer') return fail('VOR order must be for Customer');
  if (orderFor === 'Customer' && (!machineNo || !customerName || !warrantyStatus)) return fail('Customer order requires machine, customer and machine type');
  if (items.length === 0) return fail('At least one item row is required');

  const parsedItems = items.map((item) => {
    const partNo = normalizePart(item.partNo);
    const description = clean(item.description);
    const dnp = Number(item.dnp ?? 0);
    const qty = Number(item.qty ?? 0);
    const previous30dQty = Number(item.previous30dQty ?? 0);
    return { partNo, description, dnp, qty, previous30dQty };
  });
  const invalid = parsedItems.find((item) => !item.partNo || !item.description || !Number.isFinite(item.dnp) || item.dnp < 0 || !Number.isInteger(item.qty) || item.qty < 1);
  if (invalid) return fail('Every item must have valid part, description, DNP and whole quantity above zero');
  const duplicate = parsedItems.find((item, index) => parsedItems.findIndex((candidate) => candidate.partNo === item.partNo) !== index);
  if (duplicate) return fail(`Duplicate item not allowed: ${duplicate.partNo}`, 'DUPLICATE_ITEM');

  try {
    const machineMasterResult = orderFor === 'Customer' ? await saveMissingMachine(adminClient, machineNo, customerName) : null;
    const initialStatus = ['manager', 'director'].includes(approver.role) ? 'pending_manager_approval' : 'pending_approval';
    // Diary orders are created atomically by the database: order header, order lines
    // and shortage allocations commit together or all roll back. Ordinary orders
    // intentionally continue through the existing path below.
    if (diaryLinks) {
      if (!['branch','manager','admin','developer'].includes(profile.role)) return fail('You are not authorized to convert this diary', 'DIARY_FORBIDDEN');
      if (diaryLinks.length === 0 || !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(diaryConversionKey)) {
        return fail('Invalid diary conversion request', 'DIARY_INVALID');
      }
      const { data: linkedOrder, error: diaryError } = await adminClient.rpc('portal_create_order_from_diary', {
        p_actor: profile.id, p_branch: canonicalBranch, p_order_type: orderType,
        p_order_for: orderFor, p_approver: approverId, p_machine: machineNo,
        p_customer: customerName, p_call_id: callId, p_warranty: warrantyStatus,
        p_status: initialStatus, p_items: parsedItems, p_links: diaryLinks,
        p_key: diaryConversionKey,
      });
      if (diaryError) return fail(diaryError.message, 'DIARY_CONVERSION_FAILED');
      if (!linkedOrder?.id || !linkedOrder?.order_no) return fail('Diary conversion returned no order', 'DIARY_CONVERSION_FAILED');
      let commentSaved: boolean | null = null;
      if (initialComment && !linkedOrder.replayed) {
        const { error: commentError } = await adminClient.from('portal_order_comments').insert({
          order_id: linkedOrder.id, author_id: profile.id, comment_type: 'user', body: initialComment,
        });
        commentSaved = !commentError;
        if (commentError) console.error('Diary order created; initial comment could not be saved', linkedOrder.id, errorMessage(commentError));
      }
      return json({ ok: true, id: linkedOrder.id, order_no: linkedOrder.order_no,
        branch: canonicalBranch, initial_comment_saved: commentSaved, diary_replayed: Boolean(linkedOrder.replayed) });
    }


    const orderNo = `PORTAL-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
    const { data: order, error: orderError } = await adminClient.from('portal_orders').insert({
      order_no: orderNo,
      branch: canonicalBranch,
      order_type: orderType,
      order_for: orderFor,
      employee_id: profile.id,
      approver_id: approverId,
      machine_no: orderFor === 'Stock' ? null : machineNo,
      customer_name: orderFor === 'Stock' ? null : customerName,
      call_id: callId || null,
      warranty_status: orderFor === 'Stock' ? 'NA' : warrantyStatus,
      status: initialStatus,
      approval_status: initialStatus,
    }).select('id,order_no').single();
    if (orderError) throw orderError;

    const itemRows = parsedItems.map((item) => ({
      order_id: order.id,
      part_no: item.partNo,
      description: item.description,
      dnp: item.dnp,
      qty: item.qty,
      value: Number((item.dnp * item.qty).toFixed(2)),
      previous_30d_qty: item.previous30dQty,
      row_status: initialStatus,
    }));
    const { error: itemError } = await adminClient.from('portal_order_items').insert(itemRows);
    if (itemError) throw itemError;

    // Store the optional submission comment exactly like a normal order-detail comment.
    // Do not throw if this step fails: the order already exists, and callers must never
    // retry order creation merely because a comment insert failed.
    let initialCommentSaved: boolean | null = null;
    if (initialComment) {
      const { error: commentError } = await adminClient.from('portal_order_comments').insert({
        order_id: order.id,
        author_id: profile.id,
        comment_type: 'user',
        body: initialComment,
      });
      initialCommentSaved = !commentError;
      if (commentError) console.error('Order created, but initial comment could not be saved', order.id, errorMessage(commentError));
    }

    const machineNote = machineMasterResult?.warning ? ` Machine master save skipped: ${machineMasterResult.warning}` : '';
    await adminClient.from('portal_order_events').insert({ order_id: order.id, event_type: 'ORDER_CREATED', old_status: null, new_status: initialStatus, actor_id: profile.id, notes: `Created by ${profile.full_name || profile.role}. Approver: ${approver.full_name || approver.role}. Branch: ${canonicalBranch}. ${itemRows.length} item row(s).${machineNote}` });
    return json({ ok: true, id: order.id, order_no: order.order_no, branch: canonicalBranch, machine_master_warning: machineMasterResult?.warning ?? null, initial_comment_saved: initialCommentSaved });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Order creation failed', 'ORDER_CREATE_FAILED');
  }
});
