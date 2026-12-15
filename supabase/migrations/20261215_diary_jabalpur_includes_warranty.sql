-- Shared Jabalpur Parts Diary: WARRANTY is a fourth member, not a renamed branch.
-- Keep stored order.branch, diary.branch, approvals, stock and historical rows unchanged.
create or replace function public.portal_diary_group_key(p_branch text)
returns text language sql immutable parallel safe set search_path=public as $$
 select case when regexp_replace(upper(coalesce(p_branch,'')),'[^A-Z0-9]','','g')
 in ('JABALPURBHL','JABALPURHL','JABALPURPARTS','JABALPUR','WARRANTY')
 then 'JABALPUR'
 else regexp_replace(upper(coalesce(p_branch,'')),'[^A-Z0-9]','','g') end
$$;
grant execute on function public.portal_diary_group_key(text) to authenticated,service_role;

-- Retain original pending-approval and in-transit business rules.
-- Change the reporting branch membership only.
create or replace function public.portal_diary_order_pipeline(p_part text,p_branch text)
returns table(branch text,pending_qty numeric,transit_qty numeric)
language sql stable security definer set search_path=public as $$
 with targets as (
   select unnest(
     case when public.portal_diary_group_key(p_branch)='JABALPUR'
       then array['JABALPUR_BHL','JABALPUR_HL','JABALPUR_PARTS','WARRANTY']
       else array[public.resolve_portal_branch(p_branch)] end
   ) as branch
 ), pending as (
   select t.branch,
     coalesce(sum(greatest(coalesce(i.edited_qty,i.qty,0),0)),0) pending_qty
   from targets t
   left join public.portal_orders o
     on public.resolve_portal_branch(o.branch)=t.branch
     and o.status in ('pending_approval','pending_manager_approval')
   left join public.portal_order_items i
     on i.order_id=o.id
     and regexp_replace(upper(i.part_no),'[[:space:]]','','g')=regexp_replace(upper(p_part),'[[:space:]]','','g')
     and lower(coalesce(i.row_status,'')) not in ('rejected','cancelled')
   group by t.branch
 )
 select t.branch,p.pending_qty,coalesce(tr.in_transit_qty,0)::numeric as transit_qty
 from targets t
 join pending p on p.branch=t.branch
 left join lateral (
   select sum(v.in_transit_qty) in_transit_qty
   from public.portal_get_in_transit_qty(t.branch,array[p_part]) v
 ) tr on true
 where t.branch is not null;
$$;
revoke all on function public.portal_diary_order_pipeline(text,text) from public,anon,authenticated;
grant execute on function public.portal_diary_order_pipeline(text,text) to service_role;
