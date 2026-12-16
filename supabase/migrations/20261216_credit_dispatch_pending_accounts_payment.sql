-- Allow payment recording at Accounts approval without changing the approval state.
alter policy credit_dispatch_payments_insert_policy on public.portal_credit_dispatch_payments
with check (
  (public.portal_can_write_credit_dispatch_child(dispatch_id)
  and exists (select 1 from public.portal_credit_dispatches d where d.id=dispatch_id and d.approval_status in ('Approved', 'Pending Accounts Approval')))
  or (
    public.portal_saloni_can_record_cross_office_payment()
    and exists (select 1 from public.portal_credit_dispatches d where d.id=dispatch_id and d.approval_status in ('Approved', 'Pending Accounts Approval'))
  )
);

-- The application adds a 'Payment Added' event after inserting the payment.
-- Retain the existing cross-office comment exception without granting approvals/other writes.
alter policy credit_dispatch_events_insert_policy on public.portal_credit_dispatch_events
with check (
  public.portal_can_write_credit_dispatch_child(dispatch_id)
  or (
    public.portal_has_cross_branch_read('credit_dispatch')
    and event_type='Comment'
    and created_by=(select p.id from public.portal_profiles p
                    where p.auth_user_id=auth.uid() and coalesce(p.is_active,false)
                      and p.role='branch' limit 1)
    and exists(select 1 from public.portal_credit_dispatches d where d.id=dispatch_id)
  )
  or (
    public.portal_saloni_can_record_cross_office_payment()
    and event_type='Payment Added'
    and exists(select 1 from public.portal_credit_dispatches d where d.id=dispatch_id and d.approval_status in ('Approved', 'Pending Accounts Approval'))
  )
);
