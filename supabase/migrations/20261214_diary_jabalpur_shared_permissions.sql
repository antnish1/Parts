-- Shared Jabalpur daily diary; original branch provenance and order routing stay unchanged.
create or replace function public.portal_diary_group_key(p_branch text)
returns text language sql immutable parallel safe set search_path=public as $$
 select case when regexp_replace(upper(coalesce(p_branch,'')),'[^A-Z0-9]','','g')
   in ('JABALPURBHL','JABALPURHL','JABALPURPARTS','JABALPUR') then 'JABALPUR'
 else regexp_replace(upper(coalesce(p_branch,'')),'[^A-Z0-9]','','g') end
$$;
grant execute on function public.portal_diary_group_key(text) to authenticated,service_role;

drop policy if exists diary_read on public.portal_parts_diary_items;
create policy diary_read on public.portal_parts_diary_items for select to authenticated
 using (exists(select 1 from public.portal_diary_profile() p
 where p.profile_role in ('admin','developer','director')
 or (p.profile_role in ('branch','manager','super','viewer')
     and public.portal_diary_group_key(p.profile_branch)=public.portal_diary_group_key(branch))));
drop policy if exists diary_add on public.portal_parts_diary_items;
create policy diary_add on public.portal_parts_diary_items for insert to authenticated
 with check (exists(select 1 from public.portal_diary_profile() p
 where p.profile_role='branch' and p.profile_id=created_by and
 public.portal_diary_group_key(p.profile_branch)=public.portal_diary_group_key(branch)
 and regexp_replace(upper(p.profile_branch),'[^A-Z0-9]','','g')=regexp_replace(upper(branch),'[^A-Z0-9]','','g')
 and resolved_qty=0 and cancelled_at is null));

-- Editing, soft deletion and audit are only via this function; no direct UPDATE/DELETE.
create or replace function public.portal_diary_update(
 p_id uuid,p_shortage integer,p_remarks text,p_cancel boolean default false)
returns void language plpgsql security definer set search_path=public as $$
declare
 v_item public.portal_parts_diary_items%rowtype;
 v_actor public.portal_profiles%rowtype;
 v_allocated integer;
 v_has_links boolean;
begin
 select * into v_actor from public.portal_profiles
 where auth_user_id=auth.uid() and is_active=true;
 if not found then raise exception 'Active user login required'; end if;
 select * into v_item from public.portal_parts_diary_items where id=p_id for update;
 if not found then raise exception 'Diary entry not found'; end if;
 if not (
    (v_actor.id=v_item.created_by)
    or v_actor.role in ('admin','developer')
    or (v_actor.role='manager' and public.portal_diary_group_key(v_actor.branch)=public.portal_diary_group_key(v_item.branch))
 ) then raise exception 'Only the creator, manager, admin or developer can change this entry'; end if;
 if v_item.cancelled_at is not null then raise exception 'This diary entry was deleted'; end if;
 select exists(select 1 from public.portal_parts_diary_allocations a where a.diary_item_id=p_id)
 into v_has_links;
 select coalesce(sum(a.qty),0)::integer into v_allocated
 from public.portal_parts_diary_allocations a
 join public.portal_orders o on o.id=a.order_id
 where a.diary_item_id=p_id and lower(o.status) not like '%reject%'
 and lower(o.status) not like '%cancel%';
 if p_cancel and (v_has_links or v_item.resolved_qty>0) then
   raise exception 'Order-linked or resolved diary entries cannot be deleted; retain audit history';
 end if;
 if p_shortage is null or p_shortage<1 or p_shortage<v_allocated+v_item.resolved_qty then
  raise exception 'Quantity cannot be less than covered shortage';
 end if;
 update public.portal_parts_diary_items
 set shortage_qty=p_shortage,remarks=coalesce(p_remarks,''),
 cancelled_at=case when p_cancel then now() else null end,updated_at=now()
 where id=p_id;
 insert into public.portal_parts_diary_events(diary_item_id,actor_id,action,previous_value,next_value)
 values(p_id,v_actor.id,case when p_cancel then 'DELETE' else 'EDIT' end,
 jsonb_build_object('shortage',v_item.shortage_qty,'remarks',v_item.remarks),
 jsonb_build_object('shortage',p_shortage,'remarks',coalesce(p_remarks,'')));
end; $$;
revoke all on function public.portal_diary_update(uuid,integer,text,boolean) from public,anon;
grant execute on function public.portal_diary_update(uuid,integer,text,boolean) to authenticated;

-- Service-only comparison of the existing in-transit logic and not-yet-approved order quantities.
-- The UI labels pending_qty explicitly "Pending approval", not physical inventory.
create or replace function public.portal_diary_order_pipeline(p_part text,p_branch text)
returns table(branch text,pending_qty numeric,transit_qty numeric)
language sql stable security definer set search_path=public as $$
 with targets as (
 select unnest(case when public.portal_diary_group_key(p_branch)='JABALPUR'
  then array['JABALPUR_BHL','JABALPUR_HL','JABALPUR_PARTS']
  else array[public.resolve_portal_branch(p_branch)] end) as branch
 ), pending as (
 select t.branch,coalesce(sum(greatest(coalesce(i.edited_qty,i.qty,0),0)),0) pending_qty
 from targets t
 left join public.portal_orders o on public.resolve_portal_branch(o.branch)=t.branch
  and o.status in ('pending_approval','pending_manager_approval')
 left join public.portal_order_items i on i.order_id=o.id
  and regexp_replace(upper(i.part_no),'\s','','g')=regexp_replace(upper(p_part),'\s','','g')
  and lower(coalesce(i.row_status,'')) not in ('rejected','cancelled')
 group by t.branch
 )
 select t.branch,p.pending_qty,coalesce(tr.in_transit_qty,0)::numeric as transit_qty
 from targets t
 join pending p on p.branch=t.branch
 left join lateral (
  select sum(v.in_transit_qty) in_transit_qty from public.portal_get_in_transit_qty(t.branch,array[p_part]) v
 ) tr on true
 where t.branch is not null;
$$;
revoke all on function public.portal_diary_order_pipeline(text,text) from public,anon,authenticated;
grant execute on function public.portal_diary_order_pipeline(text,text) to service_role;
