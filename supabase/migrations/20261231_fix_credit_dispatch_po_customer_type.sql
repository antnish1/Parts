-- Permit PO customer type in customer master as well as dispatch records.
-- The dispatch customer-sync trigger copies customer_type into this table.
alter table public.portal_credit_customers
  drop constraint if exists portal_credit_customers_customer_type_check;
alter table public.portal_credit_customers
  add constraint portal_credit_customers_customer_type_check
  check (customer_type in ('Major Account', 'Retailer', 'Customer', 'PO'));
