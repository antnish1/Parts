-- Preserve PO number validation for new/changed PO types without blocking legacy receipt updates.
alter table public.portal_credit_dispatches drop constraint if exists credit_dispatch_po_number_required;
create or replace function public.portal_validate_credit_dispatch_po_number()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.customer_type = 'PO' and nullif(btrim(new.po_number), '') is null then
    raise check_violation using message = 'PO Number is required for PO/MAJOR ACCOUNT.';
  end if;
  return new;
end;
$$;
drop trigger if exists portal_credit_dispatch_po_number_guard on public.portal_credit_dispatches;
create trigger portal_credit_dispatch_po_number_guard
before insert or update of customer_type, po_number on public.portal_credit_dispatches
for each row execute function public.portal_validate_credit_dispatch_po_number();
