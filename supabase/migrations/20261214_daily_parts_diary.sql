-- Daily Parts Diary: additive, branch-scoped shortage register.
-- Apply only after review; never rewrites existing order data.
create extension if not exists pgcrypto;

create table if not exists public.portal_parts_diary_items (
  id uuid primary key default gen_random_uuid(),
  branch text not null,
  entry_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  part_no text not null,
  description text not null,
  dnp numeric(14,2) not null default 0 check (dnp >= 0),
  requirement_for text not null check (requirement_for in ('Stock','Customer')),
  customer_name text,
  machine_no text,
  shortage_qty integer not null check (shortage_qty > 0),
  resolved_qty integer not null default 0 check (resolved_qty >= 0),
  remarks text not null default '',
  created_by uuid not null references public.portal_profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  constraint diary_customer_required check (requirement_for = 'Stock' or nullif(trim(customer_name),'') is not null),
  constraint diary_resolution_limit check (resolved_qty <= shortage_qty)
);
create index if not exists idx_parts_diary_branch_date on public.portal_parts_diary_items(branch,entry_date desc);
create index if not exists idx_parts_diary_open on public.portal_parts_diary_items(branch,part_no) where cancelled_at is null;

create table if not exists public.portal_parts_diary_allocations (
  id uuid primary key default gen_random_uuid(),
  diary_item_id uuid not null references public.portal_parts_diary_items(id),
  order_id uuid not null references public.portal_orders(id),
  order_item_id uuid not null references public.portal_order_items(id),
  qty integer not null check(qty>0),
  created_at timestamptz not null default now(),
  unique(diary_item_id,order_item_id)
);
create index if not exists idx_parts_diary_alloc_item on public.portal_parts_diary_allocations(diary_item_id);
create index if not exists idx_parts_diary_alloc_order on public.portal_parts_diary_allocations(order_id);

create table if not exists public.portal_parts_diary_events (
  id uuid primary key default gen_random_uuid(),
  diary_item_id uuid not null references public.portal_parts_diary_items(id),
  actor_id uuid not null references public.portal_profiles(id),
  action text not null,
  previous_value jsonb,
  next_value jsonb,
  created_at timestamptz not null default now()
);

create or replace function public.portal_diary_profile()
returns table(profile_id uuid,profile_branch text,profile_role text) language sql stable security invoker
set search_path = public as $$
 select id, branch, role from public.portal_profiles
 where auth_user_id = (select auth.uid()) and is_active = true
$$;

alter table public.portal_parts_diary_items enable row level security;
alter table public.portal_parts_diary_allocations enable row level security;
alter table public.portal_parts_diary_events enable row level security;

create policy diary_read on public.portal_parts_diary_items for select to authenticated
 using (exists(select 1 from public.portal_diary_profile() p where
   p.profile_role in ('admin','developer','director')
   or (p.profile_role in ('branch','manager','super') and regexp_replace(upper(p.profile_branch),'[^A-Z0-9]','','g')=regexp_replace(upper(branch),'[^A-Z0-9]','','g'))));
create policy diary_add on public.portal_parts_diary_items for insert to authenticated
 with check (exists(select 1 from public.portal_diary_profile() p where
   p.profile_role='branch' and created_by=p.profile_id and resolved_qty=0 and cancelled_at is null
   and regexp_replace(upper(p.profile_branch),'[^A-Z0-9]','','g')=regexp_replace(upper(branch),'[^A-Z0-9]','','g')));
-- All diary edits go through the audited RPC; direct authenticated UPDATE is denied.
create policy diary_alloc_read on public.portal_parts_diary_allocations for select to authenticated
 using (exists(select 1 from public.portal_parts_diary_items i where i.id=diary_item_id));
create policy diary_events_read on public.portal_parts_diary_events for select to authenticated
 using (exists(select 1 from public.portal_parts_diary_items i where i.id=diary_item_id));

-- Security-definer writes are intentionally in a private RPC restricted to authenticated users.
-- The function validates actor, branch, ownership, and unallocated shortage under row locks.
create or replace function public.portal_diary_update(
 p_id uuid, p_shortage integer, p_remarks text, p_cancel boolean default false
) returns void language plpgsql security definer set search_path=public as $$
declare v_item public.portal_parts_diary_items%rowtype;
 v_actor public.portal_profiles%rowtype; v_allocated integer;
begin
 select * into v_actor from public.portal_profiles where auth_user_id=auth.uid() and is_active=true and role='branch';
 if not found then raise exception 'Branch login required'; end if;
 select * into v_item from public.portal_parts_diary_items where id=p_id for update;
 if not found or regexp_replace(upper(v_item.branch),'[^A-Z0-9]','','g')<>regexp_replace(upper(v_actor.branch),'[^A-Z0-9]','','g')
 then raise exception 'Diary item inaccessible'; end if;
 select coalesce(sum(a.qty),0) into v_allocated from public.portal_parts_diary_allocations a
 join public.portal_orders o on o.id=a.order_id
 where a.diary_item_id=p_id and lower(o.status) not like '%reject%' and lower(o.status) not like '%cancel%';
 if v_item.cancelled_at is not null then raise exception 'Cancelled shortage cannot be edited'; end if;
 if p_cancel and (v_allocated>0 or v_item.resolved_qty>0) then raise exception 'Linked or resolved shortage cannot be cancelled'; end if;
 if p_shortage is null or p_shortage<1 or p_shortage<v_allocated+v_item.resolved_qty then
 raise exception 'Shortage cannot be below quantities already covered'; end if;
 update public.portal_parts_diary_items set shortage_qty=p_shortage,remarks=coalesce(p_remarks,''),
 cancelled_at=case when p_cancel then now() else null end,updated_at=now() where id=p_id;
 insert into public.portal_parts_diary_events(diary_item_id,actor_id,action,previous_value,next_value)
 values(p_id,v_actor.id,case when p_cancel then 'CANCEL' else 'EDIT' end,
 jsonb_build_object('shortage',v_item.shortage_qty,'remarks',v_item.remarks),
 jsonb_build_object('shortage',p_shortage,'remarks',coalesce(p_remarks,'')));
end $$;
revoke all on function public.portal_diary_update(uuid,integer,text,boolean) from public,anon;
grant execute on function public.portal_diary_update(uuid,integer,text,boolean) to authenticated;

-- Stable computed shortage queue. History stays on original entry date.
create or replace view public.portal_parts_diary_status with (security_invoker=true) as
select d.*, coalesce(x.allocated_qty,0)::integer as converted_qty,
 greatest(0,d.shortage_qty-d.resolved_qty-coalesce(x.allocated_qty,0))::integer as unresolved_qty
from public.portal_parts_diary_items d
left join lateral (
 select sum(a.qty) as allocated_qty from public.portal_parts_diary_allocations a
 join public.portal_orders o on o.id=a.order_id
 where a.diary_item_id=d.id and lower(o.status) not like '%reject%' and lower(o.status) not like '%cancel%'
) x on true;
grant select on public.portal_parts_diary_status to authenticated;
grant select,insert on public.portal_parts_diary_items to authenticated;
revoke update,delete on public.portal_parts_diary_items from authenticated;
grant select on public.portal_parts_diary_allocations,public.portal_parts_diary_events to authenticated;

-- Record entry creation without exposing client-controlled event writes.
create or replace function public.portal_diary_record_create()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.portal_parts_diary_events(diary_item_id,actor_id,action,next_value)
 values(new.id,new.created_by,'CREATE',jsonb_build_object('shortage',new.shortage_qty,'part',new.part_no,'purpose',new.requirement_for));
 return new;
end $$;
drop trigger if exists trg_portal_diary_created on public.portal_parts_diary_items;
create trigger trg_portal_diary_created after insert on public.portal_parts_diary_items
for each row execute function public.portal_diary_record_create();
