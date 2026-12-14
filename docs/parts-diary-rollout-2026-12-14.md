# Parts Diary — release, validation and rollback (2026-12-14)

## Approved business rules
- One shared daily shortage register per branch.
- Both STOCK and CUSTOMER shortages.
- Physical shortage quantity is recorded immediately; order quantity is decided later.
- Authorized branch logins can convert requirements to existing New Order flow.
- Unresolved entries from prior days remain in Pending without copying records.
- VOR can be ordered immediately.
- Never confuse shortage, converted, billed, and physically received quantities.

## Implemented files
- Web: `app/src/features/parts-diary/PartsDiaryPage.tsx`
- Service: `app/src/services/partsDiary.service.ts`
- Existing New Order prefill and protected `create-order-action`
- Database: `20261214_daily_parts_diary.sql` followed by `20261214_daily_parts_diary_conversion.sql`
- Native Android source lives on separate mobile branch `feature/daily-parts-diary-android` rebased from `feat/part-finder-jabalpur-stock-mobile-20261212`

## Deployment order (do not skip)
1. Run web CI build, lint, unit tests, native TS typecheck + Expo export.
2. Review database migration for RLS, grants, pre-existing policies and DDL lock impact.
3. Apply the two migrations in order to Parts Connect Supabase only (project `ubkwtjyvbdvepzbxoikq`).
4. Deploy updated `create-order-action` Edge Function *after* database migration and *before* exposing diary navigation.
5. Publish web and Android clients. The native app is in its own branch and requires separate OTA publishing.
6. Verify login with a branch account: insert STOCK, insert CUSTOMER, duplicate warning, review and create an order, confirm order/allocations, test rejection and carry-forward.
7. Verify another branch cannot read or change the diary, and accounts/viewer cannot convert.
8. Verify ordinary New Order and approvals remain unchanged.

## Atomicity and retries
Diary conversion is a dedicated PostgreSQL transaction through `portal_create_order_from_diary` called by the existing Edge Function. It takes a single conversion UUID and atomically creates `portal_orders`, `portal_order_items` and `portal_parts_diary_allocations`. Retries with the same UUID return the existing order. Non-diary orders still use the original Edge Function path.

## Rollback
- Roll back web and mobile UI to previous releases first. Existing ordinary orders continue to work.
- Roll back the `create-order-action` Edge Function to its previous version.
- Leave additive diary tables and order `diary_conversion_key` column in place during emergency rollback; dropping them may destroy audit/traceability for diary-created orders.
- If needed, disable diary menu and RPC grants temporarily while investigating, rather than deleting records.
- Reconcile any diary-created orders before deciding on schema removal. Never delete historical diary allocations from production without explicit approval.

## Known limitations before go-live
- Quantities received are visible in existing order details; no separate receipt reconciliation screen is provided inside Diary.
- No automatic pending-order warning yet; this requires a branch-aware pending-qty query and careful deduplication with existing order statuses.
- Pending view currently loads the latest 1,000 diary rows per branch; add server pagination before growth exceeds that.
- Customer machine must be completed in New Order before conversion.
