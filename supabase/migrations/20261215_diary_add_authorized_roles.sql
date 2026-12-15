-- Parts Diary Android: let every active diary-authorized role record a shortage.
-- Local roles create only under their own exact location; privileged all-branch
-- roles must choose a real existing branch (never ALL_BRANCHES).
-- Existing read policies, update/delete rules, conversion and order data remain unchanged.
drop policy if exists diary_add on public.portal_parts_diary_items;
create policy diary_add on public.portal_parts_diary_items
for insert to authenticated
with check (
  resolved_qty = 0
  and cancelled_at is null
  and nullif(trim(branch),'') is not null
  and exists (
    select 1 from public.portal_diary_profile() p
    where p.profile_id = created_by
      and (
        (p.profile_role in ('branch','manager','viewer','super')
         and upper(trim(p.profile_branch)) = upper(trim(branch)))
        or
        (p.profile_role in ('admin','developer','director')
         and exists (
           select 1 from public.portal_profiles ref
           where ref.is_active = true
             and ref.branch = portal_parts_diary_items.branch
             and upper(ref.branch) not in ('ALL_BRANCHES','UNASSIGNED')
         ))
      )
  )
);
