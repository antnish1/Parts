-- Enforces Jabalpur shared diary permissions in the existing atomic order conversion.
create or replace function public.portal_create_order_from_diary(
 p_actor uuid, p_branch text, p_order_type text, p_order_for text,
 p_approver uuid, p_machine text, p_customer text, p_call_id text,
 p_warranty text, p_status text, p_items jsonb, p_links jsonb, p_key uuid
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_actor public.portal_profiles%rowtype;
 v_approver public.portal_profiles%rowtype;
 v_order public.portal_orders%rowtype;
 v_line jsonb;
 v_link jsonb;
 v_order_item uuid;
 v_diary public.portal_parts_diary_items%rowtype;
 v_total integer;
 v_alloc integer;
 v_amount integer;
 v_line_qty integer;
 v_line_part text;
 v_line_link_total integer;
 v_line_count integer:=0;
 v_matched integer:=0;
begin
 if p_key is null or p_links is null or jsonb_typeof(p_links)<>'array' or jsonb_array_length(p_links)=0
 then raise exception 'Diary conversion key and selections are required'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0
 then raise exception 'Order items are required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_key::text,0));
 select * into v_order from public.portal_orders where diary_conversion_key=p_key;
 if found then return jsonb_build_object('id',v_order.id,'order_no',v_order.order_no,'replayed',true); end if;
 select * into v_actor from public.portal_profiles where id=p_actor and is_active=true
 and role in ('branch','manager','admin','developer');
 if not found then raise exception 'Diary conversion role not permitted'; end if;
 if v_actor.role in ('branch','manager')
 and public.portal_diary_group_key(v_actor.branch)<>public.portal_diary_group_key(p_branch)
 then raise exception 'Diary order branch not permitted'; end if;
 select * into v_approver from public.portal_profiles where id=p_approver and is_active=true
 and role in ('super','manager','director');
 if not found then raise exception 'Invalid approver'; end if;
 if p_order_for not in ('Stock','Customer') or
 p_order_type not in ('VOR','SOP','ZSPL','ZMAC','LUBES')
 then raise exception 'Invalid order purpose or type'; end if;
 if p_order_type='VOR' and p_order_for<>'Customer' then raise exception 'VOR must be for Customer'; end if;
 if p_order_for='Customer' and (nullif(trim(p_machine),'') is null or nullif(trim(p_customer),'') is null)
 then raise exception 'Machine and customer required'; end if;
 if (v_approver.role in ('manager','director') and p_status <> 'pending_manager_approval')
    or (v_approver.role not in ('manager','director') and p_status <> 'pending_approval')
 then raise exception 'Approval status mismatch'; end if;
 -- Lock all source rows in deterministic order to prevent simultaneous over-allocation.
 perform 1 from public.portal_parts_diary_items d
 where d.id in (select (x->>'id')::uuid from jsonb_array_elements(p_links) x)
 order by d.id for update;
 if (select count(*) from jsonb_array_elements(p_links)) <>
    (select count(distinct (x->>'id')::uuid) from jsonb_array_elements(p_links) x)
 then raise exception 'Duplicate diary selections are not allowed'; end if;
 select count(*) into v_total from public.portal_parts_diary_items d
 where d.id in (select (x->>'id')::uuid from jsonb_array_elements(p_links) x);
 if v_total<>jsonb_array_length(p_links) then raise exception 'Diary entry missing'; end if;

 insert into public.portal_orders(order_no,branch,order_type,order_for,employee_id,approver_id,machine_no,
 customer_name,call_id,warranty_status,status,approval_status,diary_conversion_key)
 values ('PORTAL-'||(extract(epoch from clock_timestamp())*1000)::bigint||'-'||substr(replace(p_key::text,'-',''),1,6),
 p_branch,p_order_type,p_order_for,p_actor,p_approver,
 case when p_order_for='Stock' then null else p_machine end,
 case when p_order_for='Stock' then null else p_customer end,
 nullif(p_call_id,''),case when p_order_for='Stock' then 'NA' else p_warranty end,
 p_status,p_status,p_key)
 returning * into v_order;

 for v_line in select value from jsonb_array_elements(p_items) loop
  v_line_qty:=(v_line->>'qty')::integer;
  v_line_part:=upper(regexp_replace(coalesce(v_line->>'partNo',''),'\s','','g'));
  if v_line_qty<1 or v_line_part='' or (v_line->>'dnp')::numeric<0
  then raise exception 'Invalid order line'; end if;
  insert into public.portal_order_items(order_id,part_no,description,dnp,qty,value,previous_30d_qty,row_status)
  values (v_order.id,v_line_part,v_line->>'description',(v_line->>'dnp')::numeric,v_line_qty,
  round((v_line->>'dnp')::numeric*v_line_qty,2),coalesce((v_line->>'previous30dQty')::numeric,0),p_status)
  returning id into v_order_item;
  v_line_count:=v_line_count+1;
  v_line_link_total:=0;
  for v_link in select value from jsonb_array_elements(p_links)
   where upper(regexp_replace(coalesce(value->>'partNo',''),'\s','','g'))=v_line_part loop
    v_amount:=(v_link->>'qty')::integer;
    if v_amount<1 then raise exception 'Invalid diary allocation'; end if;
    select * into v_diary from public.portal_parts_diary_items where id=(v_link->>'id')::uuid;
    if v_diary.cancelled_at is not null or v_diary.requirement_for<>p_order_for
      or upper(regexp_replace(v_diary.part_no,'\s','','g'))<>v_line_part
      or (v_actor.role not in ('admin','developer') and public.portal_diary_group_key(v_diary.branch)<>public.portal_diary_group_key(v_actor.branch))
      or (v_actor.role in ('admin','developer') and public.portal_diary_group_key(v_diary.branch)<>public.portal_diary_group_key(p_branch))
    then raise exception 'Diary entry does not match order'; end if;
    if p_order_for='Customer' and (upper(coalesce(v_diary.customer_name,''))<>upper(p_customer)
        or (nullif(trim(v_diary.machine_no),'') is not null and upper(v_diary.machine_no)<>upper(p_machine)))
    then raise exception 'Customer diary entry mismatch'; end if;
    select coalesce(sum(a.qty),0) into v_alloc from public.portal_parts_diary_allocations a
      join public.portal_orders o on o.id=a.order_id
      where a.diary_item_id=v_diary.id and lower(o.status) not like '%reject%' and lower(o.status) not like '%cancel%';
    if v_diary.shortage_qty-v_diary.resolved_qty-v_alloc<v_amount
    then raise exception 'Diary shortage changed. Refresh the review before converting.'; end if;
    insert into public.portal_parts_diary_allocations(diary_item_id,order_id,order_item_id,qty)
    values(v_diary.id,v_order.id,v_order_item,v_amount);
    v_line_link_total:=v_line_link_total+v_amount;
    v_matched:=v_matched+1;
  end loop;
  if v_line_link_total>v_line_qty then raise exception 'Diary allocations exceed order line quantity'; end if;
 end loop;
 if v_matched<>jsonb_array_length(p_links) then raise exception 'Some diary selections do not match order parts'; end if;
 insert into public.portal_order_events(order_id,event_type,old_status,new_status,actor_id,notes)
 values(v_order.id,'ORDER_CREATED',null,p_status,p_actor,'Created from Parts Diary with '||v_line_count||' line(s).');
 return jsonb_build_object('id',v_order.id,'order_no',v_order.order_no,'replayed',false);
end; $$;
revoke all on function public.portal_create_order_from_diary(uuid,text,text,text,uuid,text,text,text,text,text,jsonb,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.portal_create_order_from_diary(uuid,text,text,text,uuid,text,text,text,text,text,jsonb,jsonb,uuid) to service_role;
