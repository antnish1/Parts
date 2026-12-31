-- PO-specific acceptance is independent of dispatch approval/payment status.
alter table public.portal_credit_dispatches
  drop constraint if exists portal_credit_dispatches_customer_type_check;
alter table public.portal_credit_dispatches
  add constraint portal_credit_dispatches_customer_type_check
  check (customer_type in ('Major Account', 'Retailer', 'Customer', 'PO'));

alter table public.portal_credit_dispatches
  add column if not exists po_attachment_path text,
  add column if not exists po_receipt_path text,
  add column if not exists po_accepted_at timestamptz,
  add column if not exists po_accepted_by uuid references auth.users(id);

alter table public.portal_credit_dispatches
  add constraint credit_dispatch_po_requires_attachment
  check (customer_type <> 'PO' or nullif(btrim(po_attachment_path), '') is not null);
alter table public.portal_credit_dispatches
  add constraint credit_dispatch_receipt_requires_po
  check (po_receipt_path is null or (customer_type = 'PO' and po_attachment_path is not null));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('credit-dispatch-po', 'credit-dispatch-po', false, 10485760,
  array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict (id) do update set public=false, file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

create policy credit_dispatch_po_upload on storage.objects for insert to authenticated
with check (bucket_id='credit-dispatch-po' and (storage.foldername(name))[1] = auth.uid()::text);

create policy credit_dispatch_po_read on storage.objects for select to authenticated
using (bucket_id='credit-dispatch-po' and (
  (storage.foldername(name))[1] = auth.uid()::text
  or exists (
    select 1 from public.portal_credit_dispatches d
    where (d.po_attachment_path = name or d.po_receipt_path = name)
      and public.portal_can_access_credit_dispatch(d.id)
  )
));

-- The attachment must already exist in private storage and belong to the submitting user.
create or replace function public.credit_dispatch_verify_po_file()
returns trigger language plpgsql security definer set search_path=public,storage as $$
begin
  if new.customer_type = 'PO' then
    if tg_op = 'UPDATE' then
      if new.po_attachment_path is not distinct from old.po_attachment_path then
        return new;
      end if;
    end if;
    if new.po_attachment_path is null or split_part(new.po_attachment_path,'/',1) <> auth.uid()::text
       or not exists (select 1 from storage.objects where bucket_id='credit-dispatch-po' and name=new.po_attachment_path)
    then raise exception 'Upload a valid PO attachment before submitting.'; end if;
  end if;
  return new;
end; $$;
create trigger credit_dispatch_verify_po_file_trigger
before insert or update of customer_type,po_attachment_path on public.portal_credit_dispatches
for each row execute function public.credit_dispatch_verify_po_file();

-- Only an authenticated user with dispatch access may accept a PO; acceptance is atomic.
create or replace function public.portal_accept_credit_dispatch_po(p_dispatch_id uuid, p_receipt_path text)
returns void language plpgsql security definer set search_path=public,storage as $$
declare v_count integer;
begin
  if auth.uid() is null or not public.portal_can_access_credit_dispatch(p_dispatch_id)
     then raise exception 'Not authorized to accept this PO.'; end if;
  if p_receipt_path is null or split_part(p_receipt_path,'/',1) <> auth.uid()::text
     or not exists (select 1 from storage.objects where bucket_id='credit-dispatch-po' and name=p_receipt_path)
     then raise exception 'Upload a valid receipt before acceptance.'; end if;
  update public.portal_credit_dispatches
  set po_receipt_path=p_receipt_path, po_accepted_at=now(), po_accepted_by=auth.uid()
  where id=p_dispatch_id and customer_type='PO' and po_attachment_path is not null and po_receipt_path is null;
  get diagnostics v_count = row_count;
  if v_count <> 1 then raise exception 'PO already accepted or not eligible.'; end if;
end; $$;
revoke all on function public.portal_accept_credit_dispatch_po(uuid,text) from public;
grant execute on function public.portal_accept_credit_dispatch_po(uuid,text) to authenticated;
