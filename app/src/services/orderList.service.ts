import { supabase } from '../lib/supabase';
import type { TestOrder } from './testData.service';
import { getCurrentBranchScopeValues, getCurrentPortalProfile, isSpecialCrossBranchTrackViewer } from './branchScope.service';

const ORDER_COLUMNS = 'id, order_no, branch, order_type, order_for, machine_no, customer_name, status, approval_status, approver_id, approver:portal_profiles!portal_orders_approver_id_fkey(full_name, role), processing_reference, processed_notes, processed_date, final_order_no, dbms_invoice_no, dbms_invoice_date, received_date, docket_no, transport_name, total_qty, total_value, comment_count, created_at';
const ORDER_PAGE_SIZE = 500;
const PENDING_APPROVAL_STATUSES = ['pending_approval', 'pending_manager_approval'];

type OrderListOptions = {
  pendingOnly?: boolean;
  crossBranch?: boolean;
};

/**
 * Read every matching order in bounded, consistently sorted Supabase pages.
 * A fixed total-row limit silently hides older orders as the portal grows.
 * Each page remains below the PostgREST max-rows limit.
 */
async function fetchPortalOrders(options: OrderListOptions = {}): Promise<TestOrder[]> {
  const [profile, branchValues] = await Promise.all([
    getCurrentPortalProfile(),
    options.crossBranch ? Promise.resolve(null) : getCurrentBranchScopeValues(),
  ]);
  const orders: TestOrder[] = [];

  for (let from = 0; ; from += ORDER_PAGE_SIZE) {
    let query = supabase
      .from('portal_orders')
      .select(options.pendingOnly ? ORDER_COLUMNS + ', warranty_status' : ORDER_COLUMNS)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, from + ORDER_PAGE_SIZE - 1);

    if (options.pendingOnly) {
      query = query.in('approval_status', PENDING_APPROVAL_STATUSES);
    }

    if (branchValues !== null) {
      query = query.in('branch', branchValues.length ? branchValues : ['__NO_BRANCH_SCOPE__']);
    }

    if (!options.crossBranch && profile?.role === 'super') {
      query = query.eq('approver_id', profile.id || '__NO_APPROVER__');
    }

    const { data, error } = await query;
    if (error) throw error;

    const page = (data ?? []) as unknown as TestOrder[];
    orders.push(...page);
    if (page.length < ORDER_PAGE_SIZE) break;
  }

  return orders;
}

/**
 * Only verified special logins get all-branch Track Orders visibility.
 * Do not apply this exception to approvals or other modules.
 */
export async function getTrackOrderList(): Promise<TestOrder[]> {
  const crossBranch = await isSpecialCrossBranchTrackViewer();
  return fetchPortalOrders({ crossBranch });
}

export async function getOrderList(): Promise<TestOrder[]> {
  return fetchPortalOrders();
}

export async function getApprovalOrderList(): Promise<TestOrder[]> {
  return fetchPortalOrders({ pendingOnly: true });
}
