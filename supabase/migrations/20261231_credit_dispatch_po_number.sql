-- PO number is mandatory for PO dispatches; legacy non-PO rows remain unaffected.
alter table public.portal_credit_dispatches add column if not exists po_number text;
alter table public.portal_credit_dispatches drop constraint if exists credit_dispatch_po_number_required;
alter table public.portal_credit_dispatches add constraint credit_dispatch_po_number_required
  check (customer_type <> 'PO' or nullif(btrim(po_number), '') is not null) not valid;
-- Existing PO records can be backfilled before this constraint is validated.
