-- Verified customer merge workflow, with identity confirmation and durable audit.
create schema if not exists private;
create table if not exists private.credit_customer_merge_audit (
 id bigint generated always as identity primary key,
 merged_at timestamptz not null default now(),
 source_customer_id uuid not null,
 target_customer_id uuid not null,
 actor_profile_id uuid not null,
 source_snapshot jsonb not null,
 target_snapshot jsonb not null,
 dispatch_ids uuid[] not null,
 verification_reason text
);
alter table private.credit_customer_merge_audit add column if not exists verification_reason text;
alter table private.credit_customer_merge_audit enable row level security;
revoke all on private.credit_customer_merge_audit from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.portal_merge_credit_customers(p_source_customer_id uuid, p_target_customer_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_profile public.portal_profiles%rowtype;
  v_source public.portal_credit_customers%rowtype;
  v_target public.portal_credit_customers%rowtype;
begin
  if p_source_customer_id is null or p_target_customer_id is null then
    raise exception 'Source and target customer are required';
  end if;

  if p_source_customer_id = p_target_customer_id then
    raise exception 'Source and target customer cannot be same';
  end if;

  select * into v_profile
  from public.portal_profiles
  where auth_user_id = auth.uid()
    and coalesce(is_active, false) = true
  limit 1;

  if v_profile.id is null or v_profile.role is null or v_profile.role not in ('admin', 'manager', 'developer') then
    raise exception 'Only admin, manager or developer can merge customers';
  end if;

  select * into v_source from public.portal_credit_customers where id = p_source_customer_id for update;
  select * into v_target from public.portal_credit_customers where id = p_target_customer_id for update;

  if v_source.id is null or v_source.is_active is not true then
    raise exception 'Source customer not found';
  end if;
  if v_target.id is null or v_target.is_active is not true then
    raise exception 'Target customer not found';
  end if;

  if regexp_replace(upper(trim(v_source.customer_name)), '[^A-Z0-9]', '', 'g') <> regexp_replace(upper(trim(v_target.customer_name)), '[^A-Z0-9]', '', 'g') then
    raise exception 'Customer names do not match. Merge blocked; verify customer identity.';
  end if;
  if nullif(trim(v_source.gst_no),'') is not null and nullif(trim(v_target.gst_no),'') is not null and upper(trim(v_source.gst_no)) <> upper(trim(v_target.gst_no)) then
    raise exception 'GST numbers conflict. Merge blocked.';
  end if;
  if nullif(trim(v_source.business_partner_code),'') is not null and nullif(trim(v_target.business_partner_code),'') is not null and upper(trim(v_source.business_partner_code)) <> upper(trim(v_target.business_partner_code)) then
    raise exception 'Business partner codes conflict. Merge blocked.';
  end if;

  insert into private.credit_customer_merge_audit(source_customer_id,target_customer_id,actor_profile_id,source_snapshot,target_snapshot,dispatch_ids)
  select p_source_customer_id,p_target_customer_id,v_profile.id,to_jsonb(v_source),to_jsonb(v_target),coalesce(array_agg(id),'{}'::uuid[]) from public.portal_credit_dispatches where customer_id=p_source_customer_id;

  update public.portal_credit_dispatches
  set customer_id = p_target_customer_id,
      updated_at = now()
  where customer_id = p_source_customer_id;

  update public.portal_credit_customers
  set
    address = coalesce(address, v_source.address),
    gst_no = coalesce(gst_no, v_source.gst_no),
    business_partner_code = coalesce(business_partner_code, v_source.business_partner_code),
    credit_limit = coalesce(credit_limit, v_source.credit_limit),
    updated_by = v_profile.id,
    updated_at = now()
  where id = p_target_customer_id;

  update public.portal_credit_customers
  set
    is_active = false,
    updated_by = v_profile.id,
    updated_at = now()
  where id = p_source_customer_id;

  return p_target_customer_id;
end;
$function$
;
revoke execute on function public.portal_merge_credit_customers(uuid,uuid) from public, anon;
grant execute on function public.portal_merge_credit_customers(uuid,uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.portal_merge_credit_customers_verified(p_source_customer_id uuid, p_target_customer_id uuid, p_verification_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_profile public.portal_profiles%rowtype;
  v_source public.portal_credit_customers%rowtype;
  v_target public.portal_credit_customers%rowtype;
begin
  if p_source_customer_id is null or p_target_customer_id is null then
    raise exception 'Source and target customer are required';
  end if;

  if p_source_customer_id = p_target_customer_id then
    raise exception 'Source and target customer cannot be same';
  end if;

  select * into v_profile
  from public.portal_profiles
  where auth_user_id = auth.uid()
    and coalesce(is_active, false) = true
  limit 1;

  if v_profile.id is null or v_profile.role is null or v_profile.role not in ('admin', 'manager', 'developer') then
    raise exception 'Only admin, manager or developer can merge customers';
  end if;

  select * into v_source from public.portal_credit_customers where id = p_source_customer_id for update;
  select * into v_target from public.portal_credit_customers where id = p_target_customer_id for update;

  if v_source.id is null or v_source.is_active is not true then
    raise exception 'Source customer not found';
  end if;
  if v_target.id is null or v_target.is_active is not true then
    raise exception 'Target customer not found';
  end if;

  if regexp_replace(upper(trim(v_source.customer_name)), '[^A-Z0-9]', '', 'g') <> regexp_replace(upper(trim(v_target.customer_name)), '[^A-Z0-9]', '', 'g') then
    if length(trim(coalesce(p_verification_reason,''))) < 15 then
      raise exception 'Enter a verification reason of at least 15 characters for different customer names.';
    end if;
  end if;
  if nullif(trim(v_source.gst_no),'') is not null and nullif(trim(v_target.gst_no),'') is not null and upper(trim(v_source.gst_no)) <> upper(trim(v_target.gst_no)) then
    raise exception 'GST numbers conflict. Merge blocked.';
  end if;
  if nullif(trim(v_source.business_partner_code),'') is not null and nullif(trim(v_target.business_partner_code),'') is not null and upper(trim(v_source.business_partner_code)) <> upper(trim(v_target.business_partner_code)) then
    raise exception 'Business partner codes conflict. Merge blocked.';
  end if;

  insert into private.credit_customer_merge_audit(source_customer_id,target_customer_id,actor_profile_id,source_snapshot,target_snapshot,dispatch_ids)
  select p_source_customer_id,p_target_customer_id,v_profile.id,to_jsonb(v_source),to_jsonb(v_target),coalesce(array_agg(id),'{}'::uuid[]) from public.portal_credit_dispatches where customer_id=p_source_customer_id;

  update private.credit_customer_merge_audit set verification_reason = nullif(trim(p_verification_reason),'') where id = currval(pg_get_serial_sequence('private.credit_customer_merge_audit','id'));

  update public.portal_credit_dispatches
  set customer_id = p_target_customer_id,
      updated_at = now()
  where customer_id = p_source_customer_id;

  update public.portal_credit_customers
  set
    address = coalesce(address, v_source.address),
    gst_no = coalesce(gst_no, v_source.gst_no),
    business_partner_code = coalesce(business_partner_code, v_source.business_partner_code),
    credit_limit = coalesce(credit_limit, v_source.credit_limit),
    updated_by = v_profile.id,
    updated_at = now()
  where id = p_target_customer_id;

  update public.portal_credit_customers
  set
    is_active = false,
    updated_by = v_profile.id,
    updated_at = now()
  where id = p_source_customer_id;

  return p_target_customer_id;
end;
$function$
;
revoke execute on function public.portal_merge_credit_customers_verified(uuid,uuid,text) from public, anon;
grant execute on function public.portal_merge_credit_customers_verified(uuid,uuid,text) to authenticated;
