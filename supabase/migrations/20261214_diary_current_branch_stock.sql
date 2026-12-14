-- Parts Diary: latest uploaded inventory per reporting branch, never sum historical uploads.
-- Service-role only. Web and Android fetch via authenticated diary-part-action.
create index if not exists idx_portal_inventory_diary_latest
  on public.portal_inventory_current(branch_key, report_date desc)
  where branch_key is not null and report_date is not null;

create or replace function public.portal_diary_stock_snapshot(p_part text)
returns table(branch_key text, report_date date, qty numeric, reported boolean)
language sql stable security definer set search_path=public
as $diary$
 with branch_latest as (
   select branch_key, max(report_date) as report_date
   from public.portal_inventory_current
   where branch_key is not null and report_date is not null
   group by branch_key
 )
 select b.branch_key,b.report_date,
   coalesce(sum(i.qty),0)::numeric as qty,
   (count(i.id)>0) as reported
 from branch_latest b
 left join public.portal_inventory_current i
 on i.branch_key=b.branch_key and i.report_date=b.report_date
 and upper(regexp_replace(i.item_code,'\s','','g'))=upper(regexp_replace(trim(p_part),'\s','','g'))
 group by b.branch_key,b.report_date
 order by b.branch_key
$diary$;
revoke all on function public.portal_diary_stock_snapshot(text) from public,anon,authenticated;
grant execute on function public.portal_diary_stock_snapshot(text) to service_role;
