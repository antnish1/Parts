# AGENTS.md — Parts Connect Portal

> **MANDATORY FOR ALL FUTURE AGENTS**
>
> Read this file **before** inspecting, editing, migrating, deploying, or reviewing any part of this repository. Treat it as the project operating contract. Do not start from the legacy root site or from old assumptions. When this file conflicts with the current code on `main`, inspect commit history and the user's latest explicit instruction before changing behavior.

Last consolidated: 2026-08-10  
Repository: `antnish1/Parts`  
Default branch: `main`

---

## AI agent usage and GitHub review budget (2026-12-19)

> **MANDATORY FOR ALL CODING AGENTS — COST CONTROL WITHOUT REDUCING SAFETY**
>
> The user has disabled automatic Codex GitHub code review at repository and personal settings level. Keep it disabled. This instruction governs discretionary agent behavior; it cannot enforce platform plan limits or override repository-required checks.

### Default: targeted investigation and minimal context
- Begin every task in **targeted mode**. Reuse relevant context already obtained in this task and inspect the smallest set of affected files/functions before widening scope.
- Read applicable agent instructions once per task. Do not repeatedly retrieve AGENTS.md, repository-wide listings, complete histories, full logs, or unrelated files.
- Prefer specific paths, targeted search, relevant diffs, and focused queries; do not pull complete large files when a small relevant range is sufficient.
- Expand investigation only when the evidence, dependencies, or severity of the issue requires it. Never pretend a partial inspection is a complete audit.
- Avoid duplicate tool calls, repeated builds on unchanged code, multiple agents inspecting the same code, and unrequested lengthy narrative reports.

### GitHub/Codex review controls — default OFF
- **Do not initiate automatic, exhaustive, whole-repository, or repetitive AI code reviews** for routine tasks. Do not call `@codex review`, request an additional AI reviewer, or enable automatic review settings unless the user explicitly requests it.
- A request to **fix, implement, commit, merge, or deploy is NOT a request for a full GitHub code review**.
- For normal changes, validate affected diffs and tests yourself; do not launch a separately metered GitHub review as a standard step.
- For changes to authentication, RLS, permissions, security, finances/payments, order approval state, migrations, destructive writes, or other high-risk behavior, perform sufficiently thorough **focused** code and data-integrity checks. Explain when wider inspection is required. Ask before initiating an additional plan-consuming full AI review.
- Do not bypass mandatory CI, branch protection, required human reviews, or necessary security checks. GitHub automatic review switches are controlled in ChatGPT/Codex settings, not by this file.

### Efficient task execution and verification
1. Identify scope and affected files; inspect only relevant implementation and dependencies.
2. Make the smallest safe change while preserving existing workflows, roles, production data, build patch scripts, and mobile behavior.
3. Run the narrowest meaningful checks first. Escalate to broader tests/builds when shared code or risk warrants it; never sacrifice critical verification to save usage.
4. When asked to merge/deploy, use applicable required checks and verify the resulting commit/deployment. Do **not** initiate an optional full AI review.
5. Report concisely: **Changed / Validated / Review scope / Merge or deployment status / Remaining risks**. Do not claim unperformed work succeeded.

### Review effort guide
- **Routine** (CSS, icons, copy, local UI): relevant files + focused checks; no separate AI review.
- **Moderate** (shared components, business logic, API integration): relevant dependencies + regression tests; no automatic full AI review.
- **Critical** (DB/RLS/auth/payments/migrations/security): complete necessary impact and rollback checks, scoped testing and escalation; separate full AI review only with explicit user authorization.

**Operating principle: minimum necessary repository context and review calls; preserve correctness, critical validation, and established product behavior.**

---

## 1. Project identity and purpose

**Parts Connect Portal** is Frontier Commercial Vehicles' internal parts/order operations portal. It supports branch order entry, approvals, admin processing, order tracking, delayed/VOR tracking, pending-issue management, installations/Engine & Breaker workflows, inventory, reports, docket scanning, credit dispatch, customer ledgers/aging, user management, and developer/admin functions.

The project is operational software. Preserve working business logic unless the user explicitly asks to change it.

The active frontend is:

```text
app/
```

The root-level `index.html` is legacy/reference only. **Do not implement new product work in the root legacy page unless explicitly requested.**

Primary stack:

- React 18 + TypeScript
- Vite
- React Router
- TanStack Query / Table
- Supabase
- React Hook Form + Zod
- Tailwind/CSS
- XLSX / XLSX JS Style for spreadsheet exports/imports
- Vitest / ESLint

---

## 2. Source-of-truth precedence

When determining intended behavior, use this order:

1. **The user's latest explicit instruction in the current chat**
2. **Current working code on `main` and recent commits**
3. **This `AGENTS.md`**
4. `docs/Parts_Connect_Portal_Handover.md`
5. Other docs, migration notes, patch scripts, and historical chat summaries
6. Legacy root files

Do not resurrect behavior that newer code or newer user instructions intentionally replaced.

If you discover that this file is outdated after a confirmed product decision, **update `AGENTS.md` in the same change/PR** so future agents do not regress the project.

---

## 3. Core agent rules

### 3.1 Preserve workflows first

The user has repeatedly asked for UI redesigns and mobile fixes **without disturbing working workflows**. Therefore:

- Do not rewrite business logic merely to make code cleaner.
- Do not change database status values, role permissions, approval sequencing, order lifecycle rules, quantity semantics, or table sources without tracing every consumer.
- Prefer localized fixes over broad refactors when a workflow is already working.
- Any refactor that touches approval/order status logic requires regression testing across roles.

### 3.2 Current app only

- Work in `app/` for frontend changes.
- Supabase code lives under `supabase/`.
- The many `app/scripts/apply-*.cjs` patch scripts are part of the current build/dev pipeline. **Do not delete, bypass, or duplicate their behavior casually.**
- `app/package.json` runs a long `predev`/`prebuild` patch chain. Read that chain before moving code it modifies.

### 3.3 Never guess production database structure

Before changing a query, mutation, RLS policy, Edge Function, or migration:

- inspect the current service/function/migration;
- inspect actual table/column usage in code;
- trace whether the table is production or staging/test;
- avoid bulk production writes unless explicitly required.

### 3.4 No secret leakage

Never commit Supabase service-role keys, passwords, access tokens, private API keys, or production credentials. Use environment variables and `.env.example` patterns.

---

## 4. Production vs staging/test data — critical safety boundary

The project has historically mixed production master data with staging/test workflow tables. Do **not** infer from a service filename that a table is test-only.

### Production master usage established in project history

Parts lookup/search uses:

```text
public.part_master
```

Machine lookup/search uses:

```text
public.machine_master
```

Approved machine behavior:

- read/search `machine_master`;
- when a customer order uses a machine number that does not exist, ask for customer name in a popup;
- submit may insert the missing machine/customer into `machine_master`;
- customer name on the main New Order form remains read-only.

Historically approved live access:

```text
part_master: read/search only
machine_master: read/search + insert missing machine/customer during order creation
```

Production-sensitive tables referenced historically include:

```text
requests
users
part_master
branch_mapping
inventory_current
inventory_staging
inventory_changes
machine_master
```

### Staging/test workflow tables historically used

The order workflow has used tables such as:

```text
test_orders
test_order_items
test_order_events
test_order_comments
test_order_comment_attachments
test_profiles
test_branch_mapping
test_inventory_*
```

**Important:** this list is historical, not permission to assume the entire application still uses these tables today. Inspect current code before each change. The filename `Test Tables in Production.txt` and earlier handover notes exist because test-named tables have been used in the deployed app.

Do not migrate staging/test workflow tables to live replacements unless the user explicitly asks or the current code/history clearly shows that migration has already happened.

---

## 5. New Order workflow — protected behavior

Primary page:

```text
app/src/features/orders/NewOrderPage.tsx
```

Related services/functions historically include:

```text
app/src/services/testPart.service.ts
app/src/services/testMachine.service.ts
supabase/functions/create-order-action/index.ts
```

### Machine lookup

Expected behavior:

1. User enters Machine Number.
2. App performs a backend lookup against `machine_master`.
3. During machine lookup, the UI should use a clear centered/faded full-screen loader and lock/read-only the relevant form state so the user cannot create conflicting edits.
4. If machine exists, Customer Name is populated automatically and remains read-only.
5. If machine is missing, show a popup requesting Customer Name.
6. Popup value fills the read-only Customer Name field.
7. Order submission may save that missing machine/customer into `machine_master`.
8. Failure to save the missing machine record must not unnecessarily destroy an otherwise valid order workflow; project history includes a change making machine-insert failure non-blocking with a warning. Verify current behavior before altering it.

### Part lookup

- Part Description is read-only.
- Do **not** preload the full `part_master` merely to support part entry.
- Part lookup should occur through the backend after the user enters the part number and confirms/leaves the field (historically requested as entry + `Tab`).
- A `lookup-part-action` flow was introduced for backend lookup and filling description/DNP-related data.
- Preserve fast lookup behavior and avoid large client-side master downloads.

### New Order UI

- Keep the screen compact and professional.
- Avoid excessive heading/description height.
- Machine Type options are:

```text
U/W
B/W
```

- Customer Name: read-only in main form.
- Part Description: read-only.
- Submit loader must appear immediately on click.
- Avoid duplicate success/error popups. New Order historically kept a single Order Placed summary rather than both a global and local success modal.

### Mobile parts builder

A specific mobile fix was added for the New Order parts builder so these fields do not overlap:

```text
30D Qty
Category
Value
```

The intended mobile presentation is label above value with sufficient height/spacing, not both forced into one cramped flex row.

Relevant historical file:

```text
app/src/mobile-parts-builder-fix.css
```

Do not regress this layout.

---

## 6. Order tables and navigation — global UX contract

Where order tables appear (including Approvals, Approved, Track Orders, and equivalent order-list surfaces):

- the **entire row should be clickable** to open the order/detail/review page;
- do not require a separate `View` action merely to open the row;
- avoid redundant `View` buttons when row click already performs navigation;
- interactive controls inside a row must stop propagation so they do not accidentally open the row.

### Back behavior

The user explicitly requires Back buttons to return to the **actual previous page/state**, not a hardcoded generic route. Preserve browser/history semantics where practical (`navigate(-1)` or equivalent), including query/filter context.

### Search/filter persistence

- Universal search exists in `AppLayout.tsx` and routes to Track Orders using a query such as `/orders/track?q=...`.
- Track Orders should honor the query and filter accordingly.
- Preserve search/filter state across detail navigation where current code supports it.

---

## 7. Roles and access

> **Accounts navigation rule (2026-09-23):** Accounts users must not see or access Part Location Finder. Keep `/parts/location-finder` and its child routes hidden/blocked for the `accounts` role while preserving access for roles that already had it.

The React router currently includes role-oriented surfaces for branch users, approval users, managers, admins, developers, and other operational users.

Current route families include:

```text
/orders/new
/orders/track
/orders/delayed-vor
/orders/pending-issue
/orders/:orderId
/orders/:orderId/correct
/approvals/review/:reviewOrderId
/approvals/:queue
/admin/:queue
/manager/dashboard
/developer/workspace
/uploads
/inventory/upload
/reports
/docket-scanner
/credit-dispatch...
/installations...
```

Role home routing is controlled through auth/role guard code; do not hardcode alternate role landing behavior without inspecting `roleGuards` and `AppRouter`.

### Login

The portal supports User ID-style login through an internal alias pattern:

```text
USERID@portal.local
```

Example: entering `DAMOH01` maps to an internal address such as `damoh01@portal.local`.

Do not expose the alias implementation unnecessarily in the UI.

---

## 8. Manager role — protected behavior

### Pending approvals badge

Manager navigation should show the **number of orders pending manager approval directly in the left sidebar**, similar to the admin role's actionable count.

If counts differ between the menu badge and page list, fix the underlying shared query/status definition rather than hardcoding the displayed number.

### Manager Approvals list

The user explicitly changed manager approval behavior:

- do **not** show Approve and Reject buttons directly in the approvals table;
- the list should lead to a separate review page;
- clicking Review / the row opens that page; do not expand review controls beneath the table.

### Manager review page

The intended manager review experience is deliberately simplified.

Do not show a collection of per-row Save/Approve/Reject action buttons.

Core actions are:

```text
Accept Edits
Approve Original Qty
```

When a manager changes quantity values:

- edits should not require saving each individual row separately;
- one click on **Accept Edits** should persist the edited quantities and continue through the established approval workflow;
- edited quantities should remain stored in the edited-quantity field used by the existing workflow;
- **Approve Original Qty** should proceed with the original quantities through the existing workflow.

Before changing this behavior, trace current implementation because later commits/patch scripts may have refined details.

---

## 9. Quantity semantics — do not break

Historically the project distinguishes original quantity from edited quantity.

A recurring rule in reporting/aggregation has been:

```text
use edited quantity if it has a non-blank value; otherwise use original Qty
```

Do not collapse `Qty` and `editedqty` into one database field without explicit instruction.

Manager editing must preserve the existing downstream semantics: original quantity remains recoverable; edited quantity represents the manager-adjusted quantity when applicable.

---

## 10. Status presentation

The user prefers clean, professional status treatment.

- Avoid button-like status badges where status is informational only.
- Prefer clean inline status labels with strong readability.
- Do not invent new status strings because they often participate in filtering, KPIs, counts, and workflow transitions.
- Search for canonical status helpers/scripts before changing display mappings.

Relevant build-time scripts include names such as:

```text
apply-track-order-canonical-status.cjs
apply-track-order-status-refresh.cjs
apply-cd-progress-status.cjs
apply-track-kpi-render-state.cjs
```

Any status change requires checking sidebar counts, Track Orders, approvals, reports, and KPIs.

---

## 11. Delayed VOR and Pending Issue

The correct product label is:

```text
Delayed VOR
```

Do not rename it to another variation unless explicitly requested.

The app has dedicated routes/features for:

```text
/orders/delayed-vor
/orders/pending-issue
```

Recent history includes:

- Delayed VOR ageing category updates;
- Pending Issue pagination/KPI/navigation fixes;
- Pending Issue Excel export functionality.

When modifying these pages, inspect recent commits and their current service logic rather than rebuilding from old screenshots or memory.

---

## 12. Engine & Breaker / installation workflow

The installation module was renamed/presented as **Engine & Breaker** in navigation during July 2026 work.

Recent work included:

- expanded access/acceptance workflow;
- reporting;
- required equipment number;
- privileged completion access;
- Excel import;
- corrected Excel date parsing;
- Parts Master description lookup during imports;
- installation detail/list/new routes.

Do not rename this module back to generic Installation in user-facing navigation without checking current UI/user instruction.

Excel imports must be handled carefully, especially dates (`dd/mm/yyyy` history) and description lookup from Parts Master.

### Engine & Breaker Invoice → Register intake

The module now has two user-facing submenu destinations:

```text
/installations/invoices   Invoice
/installations            Register
```

Invoice intake is intentionally separate from `portal_installation_entries`. A saved invoice records JCB invoice/date, Parts Master part + description, Engine/Rock Breaker type, serial no., optional DBMS no., and the uploaded JCB invoice. The Invoice Details table exposes **Register** for unregistered rows.

For Invoice → Register handoff, keep these values distinct: **JCB Invoice No.** and the uploaded **JCB Invoice** come from Invoice intake automatically; **DBMS No.** also comes from Invoice intake automatically; **DBMS Invoice No.** is a separate Stage Two value entered later by the branch. Do not ask for JCB Invoice No. again in Stage Two, and do not map DBMS No. into DBMS Invoice No.

Registering from an invoice opens `/installations/new?invoice=<invoice-id>`; invoice-derived fields are prefilled/locked and the existing installation entry is created through the invoice-link RPC so one invoice row cannot silently create multiple installation entries. Preserve the existing Pending → Acceptance Pending → Accepted installation lifecycle and do not collapse invoice intake into the installation register.

---

## 13. Credit Dispatch module

> **Current approval contract (2026-09-23):** Credit Dispatch is a strict two-stage workflow: Branch submits → Pending Accounts Approval → Accounts approves → Pending Manager Approval → Manager approves → payment recovery. Accounts may review only the Accounts stage; Manager may review only the Manager stage; Developer is the only override role for either review stage. Rejection by Accounts or Manager is final. Any correction, including one requested by Manager, must be corrected by the owning Branch and resubmitted back to Pending Accounts Approval so Accounts must approve again before Manager can act. Keep final database approval status as Approved after Manager approval so existing payment/ledger/aging logic continues; the user-facing progress label is Payment Pending.


Current routes include list, detail, new request, reports, customers, profile, ledger, and aging pages.

The codebase contains patch scripts for:

- progress/status UI;
- action design;
- compact review dates;
- correction/resubmit workflow;
- customer ledger;
- credit customer save;
- polling replacement;
- overdue/aging polish.

Treat this as an established workflow. Do not simplify it into a generic order page without tracing status transitions and customer ledger effects.

---

## 14. Mobile accessibility is mandatory

The user explicitly requested a full mobile audit and then asked to implement **all mobile fixes without disturbing working workflows**.

Therefore every feature change must be checked at mobile widths, not merely desktop.

Minimum mobile requirements:

- no horizontal clipping of core controls;
- no labels overlapping values;
- tables degrade gracefully through the project's responsive table effects or controlled scrolling/cards;
- buttons remain tappable and do not stack over one another;
- drawers/sidebar/nav remain usable;
- modals fit viewport height and can scroll internally;
- loaders remain centered and visible;
- forms preserve correct input order and readable labels;
- sticky/fixed elements do not hide content;
- table row click remains available on touch devices.

Existing global responsive logic includes:

```text
ResponsiveTableEffects
```

and mobile-specific CSS/patch scripts. Inspect before adding another competing responsive system.

---

## 15. Visual/design direction

The user previously allowed substantial visual redesign, but asked to preserve workflow/business logic.

Current design direction:

- professional internal operations portal;
- compact, information-dense but readable;
- minimal wasted vertical space;
- strong text/background contrast;
- subtle section differentiation is acceptable;
- avoid childish, decorative, or overly flashy UI;
- clear hierarchy for operational actions;
- status text should not look like unnecessary buttons;
- mobile and desktop should feel like the same product.

Historically emphasized action colors:

- Sign Out: red/white
- Bulk Parts Upload: dark navy/yellow

Do not treat those as a universal palette rule; preserve them where still used unless a later design system has replaced them.

---

## 16. Sidebar/header contract

Historical decisions include:

- profile/user details in the sidebar area;
- brand/logo identity in the main header area;
- actionable counts in the sidebar for role-specific pending work;
- universal search in the header/layout.

If redesigning navigation, retain role visibility rules, counts, search, sign out, and mobile navigation behavior.

---

## 17. Feedback, loaders, and duplicate UI

Reusable feedback/loading components live around:

```text
app/src/components/ui/FeedbackModal.tsx
app/src/components/ui/GlobalStatusEffects.tsx
```

Historical loader components/variants include:

```text
FeedbackModal
ActionLoader
InlineLoader
ButtonLoader
```

with loader variants such as:

```text
orbit
scanner
comet
matrix
pulse
```

The global success/error scanner was intentionally removed from normal feedback flow to stop duplicate popups.

Rules:

- one user action should generally produce one success/error feedback surface;
- loaders should begin immediately for submit/lookup actions;
- do not reintroduce a second global modal on top of a page-specific result modal;
- machine lookup should lock conflicting inputs while active.

---

## 18. Tables, pagination, and performance

The portal deals with growing operational datasets. Avoid unbounded client-side loading.

- Prefer paged/server-filtered queries for large order lists.
- Preserve item-derived order logic where already implemented.
- Do not fetch an entire master table just to support autocomplete/lookup.
- Keep Track Orders, Approvals, Order Detail, Pending Issue, Delayed VOR, and reports performant.
- If a list is slow, trace query count, nested item fetches, and repeated polling before adding arbitrary loaders or timeouts.

The codebase already contains performance patch scripts for approval and order detail pages; inspect them before introducing new fetch paths.

---

## 19. Spreadsheet import/export rules

The app uses `xlsx` and `xlsx-js-style` and has operational Excel workflows.

When changing import/export:

- preserve expected column names/order where the feature already has a template;
- preserve dates in the business's expected representation;
- validate blank/invalid rows instead of silently corrupting them;
- do not assume Excel dates are always JS date strings;
- large exports should use currently established data-fetch patterns;
- Pending Issue exports were added in August 2026—do not regress them;
- Engine & Breaker Excel imports have had explicit fixes for date and Parts Master description mapping.

---

## 20. Build system and patch scripts — read before refactoring

Current `app/package.json` runs many patch scripts automatically in both `predev` and `prebuild` before TypeScript/Vite.

This means a source file may be transformed/generated before build.

**Before editing any feature that appears in a patch script name:**

1. open the relevant `app/scripts/*.cjs` file;
2. understand whether it inserts/replaces code in the target file;
3. update both the source and patch mechanism when necessary;
4. run build after the patch chain, not only isolated TypeScript checks.

Never delete the patch chain simply because it looks unusual. It is technical debt, but currently part of production behavior.

---

## 21. Validation requirements for code changes

For frontend changes, from `app/` run the most relevant available checks:

```bash
npm run build
npm run lint
npm test
```

At minimum, a production-facing change should pass `npm run build` unless a known environment limitation prevents it.

For workflow/UI changes, also manually verify relevant routes/roles at desktop and mobile widths.

### Required regression focus by change type

**New Order:** machine lookup, missing-machine popup, part lookup, quantity builder, submit loader, success UI, mobile layout.

**Approvals:** role visibility, pending counts, review navigation, edited/original quantity behavior, resulting status/order state.

**Track Orders:** row click, query/search, filters, pagination, canonical status, order detail navigation, Back behavior.

**Delayed VOR/Pending Issue:** KPI counts, pagination, filters, ageing/category mapping, export.

**Engine & Breaker:** access, equipment number, entry/edit/completion flow, Excel import, report output.

**Credit Dispatch:** status transitions, customer balance/ledger/aging, correction/resubmit, reports.

---

## 22. Supabase deployment discipline

Supabase migrations and Edge Functions are not automatically safe merely because frontend code compiles.

Historical deployment commands included:

```bash
supabase db push
supabase functions deploy create-order-action
supabase functions deploy update-portal-user
```

Only run/deploy the migrations/functions actually changed.

Before any production DB change:

- inspect migration SQL;
- confirm whether it alters RLS, grants, production rows, constraints, or columns;
- avoid destructive migration patterns;
- make changes idempotent where feasible;
- confirm frontend compatibility with existing rows.

---

## 23. Hosting/deployment

The project history has used/mentioned both Cloudflare deployment and Vercel production deployment. Recent repository history in August 2026 includes an explicit **Vercel production deployment trigger**.

Do not assume the deployment platform from memory. Inspect current repository config and the user's current request before changing hosting configuration.

After deployment, hard refresh/cache invalidation has been necessary for some frontend fixes.

---

## 24. Git workflow

Repository:

```text
antnish1/Parts
```

Default branch:

```text
main
```

Historical work has sometimes been committed directly to `main`, and other work has been merged via `agent/*` branches/PRs.

For future agent work:

- inspect current branch and repo state first;
- do not overwrite unrelated work;
- prefer focused commits;
- for larger/riskier changes, use a feature/`agent/*` branch and PR unless the user explicitly wants direct `main` changes;
- if another colleague is working on a feature branch, preserve their branch and use preview deployment/testing before merge;
- never force-push or rewrite shared history without explicit approval.

---

## 25. Known important files

This list is not exhaustive, but future agents should inspect these first when relevant:

```text
app/src/routes/AppRouter.tsx
app/src/layouts/AppLayout.tsx
app/src/features/orders/NewOrderPage.tsx
app/src/features/orders/OrderDetailPage.tsx
app/src/features/orders/OrderDataCorrectionPage.tsx
app/src/features/tracking/TrackOrdersPage.tsx
app/src/features/tracking/DelayedVorPage.tsx
app/src/features/tracking/PendingIssueOrdersPage.tsx
app/src/features/approvals/ApprovalsPage.tsx
app/src/features/manager/ManagerDashboardPage.tsx
app/src/features/installations/InstallationListPage.tsx
app/src/features/installations/NewInstallationPage.tsx
app/src/features/installations/InstallationDetailPage.tsx
app/src/features/credit-dispatch/
app/src/services/testPart.service.ts
app/src/services/testMachine.service.ts
app/src/components/ui/GlobalStatusEffects.tsx
app/src/components/ui/FeedbackModal.tsx
app/src/components/tables/ResponsiveTableEffects.tsx
app/src/mobile-parts-builder-fix.css
supabase/functions/create-order-action/index.ts
supabase/functions/update-portal-user/
supabase/migrations/
docs/Parts_Connect_Portal_Handover.md
```

Always confirm current paths because code may have moved.

---

## 26. Historical fixes that must not be accidentally reversed

These are specifically worth preserving unless current code proves they were intentionally superseded:

- production `part_master` lookup instead of deprecated test part master source;
- production `machine_master` lookup and missing machine/customer insertion workflow;
- missing machine save failure not unnecessarily blocking order creation;
- backend part lookup rather than preloading all Parts Master data;
- Customer Name and Part Description read-only on New Order;
- immediate Submit Order loader;
- no duplicate success/error popups;
- compact New Order UI;
- U/W and B/W machine type values;
- universal search routing into Track Orders;
- table rows clickable without redundant View buttons;
- Back returns to actual previous page/state;
- manager sidebar pending approval count;
- manager Approvals has no direct Approve/Reject buttons in list;
- separate manager review page;
- manager quantity edits accepted in one **Accept Edits** action;
- **Approve Original Qty** alternative retained;
- mobile New Order parts builder label/value overlap fixed;
- global mobile layout improvements retained;
- correct label **Delayed VOR**;
- clean inline statuses rather than button-like status badges;
- Pending Issue pagination/KPI/export fixes;
- Engine & Breaker equipment number/import/date/description fixes;
- current CI/build patch chain retained unless deliberately migrated.

---

## 27. When the user asks for a new change

Use this sequence:

1. Read `AGENTS.md`.
2. Pull/inspect latest `main` or current target branch.
3. Read the target feature and relevant service/Edge Function.
4. Search recent commits for the feature name to understand why existing code looks the way it does.
5. Check relevant `app/scripts/apply-*.cjs` transforms.
6. Identify role/workflow/database/mobile impact.
7. Implement the smallest robust change.
8. Build/test.
9. Test affected workflow at desktop + mobile.
10. If product rules changed, update `AGENTS.md` in the same change.

---

## 28. Things an agent must NOT do by default

- Do not switch the project back to the root legacy HTML app.
- Do not preload all `part_master` rows for New Order lookup.
- Do not make Customer Name or Part Description freely editable in the main New Order form.
- Do not add direct manager Approve/Reject controls back into the approvals list.
- Do not force a manager to save each edited quantity one row at a time.
- Do not add redundant View buttons to order tables if row-click opens the detail.
- Do not hardcode Back to a fixed page when history/navigation state is available.
- Do not rename Delayed VOR casually.
- Do not replace informational statuses with oversized action-style badges.
- Do not migrate test/staging tables to production counterparts by assumption.
- Do not perform destructive production migrations without explicit instruction.
- Do not remove patch scripts just to make the repository look cleaner.
- Do not ignore mobile layout.
- Do not commit secrets.
- Do not silently change workflow statuses or role permissions.

---

## 29. Documentation maintenance rule

This file is intentionally mandatory and should evolve with the portal.

Whenever a future agent completes a change that alters any of the following, update the relevant section here:

- production/staging table boundaries;
- role permissions;
- order/approval lifecycle;
- quantity semantics;
- route structure;
- deployment platform;
- New Order lookup/submit behavior;
- mobile navigation/table strategy;
- major module names;
- irreversible migration requirements.

Keep detailed implementation notes in normal docs/PRs, but keep the **durable product rules and safety boundaries here**.

---

## 30. First message for future agents

A future agent entering this repository should act as though it has received this instruction:

> Read `/AGENTS.md` completely before making any change. Work in the React app under `app/`, preserve established workflows, inspect recent commits and patch scripts before editing, treat production Supabase data carefully, and validate all affected roles on both desktop and mobile. If the user's new instruction conflicts with this file, the user's latest explicit instruction wins and `AGENTS.md` should be updated with the new durable rule.

---

## 31. In Transit calculation — processed same-branch rule (2026-10-15)

- **Include PROCESSED items and orders** in the branch-wide In Transit total and order detail popup whenever they have unreceived effective quantity, regardless of age. This supersedes the 2026-10-10 processed-order exclusion.
- The calculation is by **canonical order branch and part number**, not across branches or by the current user's branch. Do not display JABALPUR_PARTS quantities within MANDLA orders.
- In mixed-status orders, a PROCESSED item is not yet dispatched, so do not exclude it using its parent order's PARTIALLY DISPATCHED / DISPATCHED 15-day billing-age window. Truly dispatched item lines still obey the window.
- Preserve received/issued/rejected/pending exclusions, approved/partially received semantics, edited quantity, receipt deduction, final DBMS order numbers and RLS.
- Keep both SQL RPCs (`portal_get_in_transit_qty` and `portal_get_in_transit_details`) synchronized. Refer to `docs/in-transit-processed-same-branch-2026-10-15.md` for migration, rollback and validation.

## 33. Developer workspace — complete user-profile register (2026-10-16)

- The developer workspace must display **all** portal user profiles, not just the most recent 12 or first 50.
- Fetch `portal_profiles` in stable, bounded pages to avoid both the legacy 50-row limit and default API row limits; expose clear loading/error states rather than silently showing an incomplete list.
- Label the section **All User Profiles** and support searching by user ID/name/branch/role, branch/role/active filters, and pagination or Show All.
- Keep existing developer-only route authorization and the current create/edit/activate/deactivate Edge Function workflows. Do not change credentials, user roles, database policies or data in a display-only improvement.

## 32. Legacy dispatch evidence and In Transit 15-day guard (2026-10-16)

- Preserve section 31 for genuinely **PROCESSED, not yet dispatched** items. Do **not** infer that an individual part was dispatched merely because another item in the same order was dispatched.
- Imported items may erroneously retain `row_status=PROCESSED` despite explicit per-item `dispatch_status_legacy=DISPATCHED` or `PARTIALLY DISPATCHED`. That **per-item dispatch proof** overrides the misleading processed label for In Transit and the popup.
- Truly dispatched items, including imported processed-misclassified rows and partially received items with dispatch proof, must obey the **15-day billing-age window**. Old dispatch rows contribute zero In Transit. In Transit quantity always reflects only recent *dispatched-but-not-received billed units*, not unbilled stock demand.
- Both SQL RPCs `portal_get_in_transit_qty` and `portal_get_in_transit_details` must use identical dispatch-evidence and age rules. Legacy `portal_order_item_billings.billing_date_raw` may contain Excel serial dates or `DD.MM.YYYY` and must be read using safe date parsing.
- Never mark historical items Received just because 15 days elapsed. Physical confirmation and auditable receipt details are required. When historical receipt date is verified but billed quantity is below the ordered quantity, reconcile only the **billed** quantity as received and keep the row `PARTIALLY RECEIVED`.
- Preserve `requests` source data, existing invoice numbers and original status fields; use a dated administrative audit event with an exact pre-change snapshot. Do not impersonate a portal user on backend fixes.
- Changes affecting the 15-day window need read-only total/detail parity checks, branch scoping verification, and CI before production migration.

## 34. Optional comment during new order submission (2026-10-16)

- Every eligible role that can create a Parts Connect order (branch, admin, super, manager, developer) must see a **compact, optional** comment textarea **above the Parts Builder table**, directly below its heading. Show only the textarea with its existing optional-instructions placeholder and unobtrusive character counter, without any external visible label or optional badge. Use readable input text, minimal padding and an initially short, resizable field. Blank or whitespace-only text is valid; the user must not be forced to comment.
- Submitted text is saved as a **normal** `portal_order_comments` entry using `comment_type='user'`, `author_id` of the order creator's existing `portal_profiles.id`, and the newly created order ID. It must show in the existing Comments & Order Activity, comment counts, and other normal-comment consumers without special display treatment or a new comments table.
- The `create-order-action` Edge Function writes the comment after creating the order and items. The client may save it once as a fallback if the function is older or the first insert fails, but **never** resubmit or duplicate an order to retry a failed comment. Show an explicit warning and preserve text on the success popup if both attempts fail.
- Preserve immediate Submit loader, existing success summary, validation, user/branch permissions and historical orders. Avoid required migrations and avoid creating Android builds for this feature. See `docs/order-submission-comment-2026-10-16.md` for release coordination.

## 34. Order/approval inventory is latest uploaded branch snapshot (2026-10-16)

- Display part **Inv dd/mm/yy** immediately after **Pending Qty** in every order item or approval item table where inventory is shown. The small date must be `portal_inventory_current.report_date`, not today's calendar date or the order registration date.
- `portal_inventory_current` is **upserted** and retains older report-date rows (e.g., 2026-06/07 beside 2026-10 rows). Never sum old rows together with the newest uploaded branch inventory. Query latest available `report_date` across the resolved branch scope and include only rows with that exact date, even for parts missing from that report.
- Use canonical `branch_key` scoped by `getBranchCalculationScope`, protecting Jabalpur's shared DFM003 inventory from historical rows with NULL branch_key. Do not restore the legacy unkeyed central-branch fallback in the build patch.
- Older branch reports must display their **real** report date (e.g., DAMOH may be 25/06/26), and branches with no report show `Inv —` rather than a fabricated date or a misleading zero.
- Both Order Details and Approval Item Review use `getCurrentInventoryByBranchParts`; the latter has Pending Qty → Inv date → In Transit. Existing inventory values/quantities are **not** mutated when changing the display.
- The order-detail Excel report should follow the same column order and header. Keep existing role permissions and queries working, and validate prebuild patch injection and regression tests.


## 35. Saloni Track Orders cross-branch view and comments (2026-10-17)

- Only the **active SALONI account**, verified by exact portal profile ID `6a4fad26-55bb-4894-a2cd-e2b2cfa070e8` **and** linked Supabase auth ID `767bd1c7-3c4c-4925-b125-888a27906250`, may see orders across all branches on **Track Orders**. No matching by full name alone, role, or branch.
- Apply the exception in `getTrackOrderList` for Track Orders and in the existing order-detail branch guard, both using the same exact-authenticated-account helper. Do not broaden `getOrderList`, the approval register, new order permissions, branch scoped services, manager/admin processing, or any other branch user's scope.
- Saloni may open any order and post a normal comment using the existing authenticated comment flow. Her exception conveys **no approval, rejection, processing, quantity changes, issuance, or order edits**. Existing active-profile/RLS checks still apply.
- Fetch Track Orders using stable bounded pages for Saloni, rather than silently truncating at 1,000 orders. Preserve filtering, search, sorting, and comment badges.

## 2026-10-22 — Director global operational access

- The active `director` role is an owner-level operational role with `ALL_BRANCHES` branch scope.
- Director must see **every current portal navigation module** and data from **all branches**, including TA/DA, Credit Dispatch, Engine & Breaker, order operations, inventory, pricing, reports, and user profiles.
- Preserve existing role rights and order lifecycle/approval sequences; Director joins existing authorized actions, not a new approval stage.
- Frontend access alone is insufficient: keep module RLS, database RPC checks, and Edge Function role checks aligned. Only active Director profiles receive these privileges.
- User-management/maintenance operations for Director use the established authorization and audit mechanisms.
- Do not regress the Manager/Director combined role checks in `AppLayout` during prebuild patch scripts.


## 2026-11-23 — Shubham Chakaravarti permission parity with Saloni Patel

- The specifically verified, active branch login SHUBHAM (portal profile `d90d0384-540c-43bf-b7b7-07d60814be67`, Supabase auth `d49ab8cd-4169-4de3-86a3-a70cf5ad377e`) has the same special cross-branch permissions as SALONI, without changing base role or office.
- Both identities can see all-branch Track Orders, view order details, and add normal order comments through the existing authenticated comments flow. Do not extend this to the global order list, approvals, processing, or editing.
- Both identities have read-only all-branch visibility to TA/DA and Credit Dispatch, including the existing Credit Dispatch comment-only exception. Neither can perform cross-branch payment, approval, or receipt operations.
- Both may choose any office when creating a TA/DA dispatch, subject to the existing create RPC and validations. This is a narrowly scoped TA/DA creation exception, not blanket cross-branch write access.
- Authenticate exact profile ID, auth ID, active branch role and legacy login; never authorize by name alone. Existing SALONI access remains unchanged.


## 2026-11-25 — Manager Inventory navigation

- Active Managers can open the **Inventory** read-only lookup as a separate menu item at `/inventory`, in addition to the existing **Manager Dashboard** at `/manager/dashboard`. Both use the same inventory position and transaction lookup component without copying business logic.
- Do not grant Managers access to `/inventory/upload` or arbitrary `/inventory/*` routes as part of this navigation fix. Developer-only inventory upload permissions remain unchanged; Director access follows its established role guard.
- Keep the separate navigation entries visible on the responsive portal, including the mobile More menu. The Android native Workbench UI is maintained separately and requires its own source change.

## 2026-11-28 — SALONI cross-office Credit Dispatch payment recording

- Only the exact verified active SALONI login (profile `6a4fad26-55bb-4894-a2cd-e2b2cfa070e8`, auth `767bd1c7-3c4c-4925-b125-888a27906250`, role branch, JABALPUR_BHL) may use **Add Payment** for approved Credit Dispatch records belonging to any office.
- Implement in the Credit Dispatch list desktop/mobile actions, with a separate Supabase authorization helper and narrowly scoped payment/event INSERT policies. Payment amount/status/balance validations remain unchanged.
- This exception **does not** extend to SHUBHAM, other branch logins, Credit Dispatch creation/editing/approval, TA/DA write access, or any other workflow; the prior 2026-11-23 rule is superseded only for SALONI's cross-office Credit Dispatch payment action.

## 2026-11-28 — Customer Credit Exposure

- Customer register, ledger and aging include Approved, Pending Accounts Approval, Pending Manager Approval and both Correction Requested statuses. Closed approved credits retain history; rejected credits are separately disclosed unresolved exceptions, not counted in exposure. Drafts are excluded. Approval stages and payment authorization remain unchanged.
- Aggregate dispatch balances once per dispatch; never join payment rows into credit totals. Preserve security-invoker RLS views and existing customer IDs. Individual customer ledger must expose dispatch status and transaction history separately, with office-scoped totals and exports.


## 2026-12-10 — Billing upload chunk identity

- For an order item, a nonblank invoice number and delivery number together identify a single billing chunk. Reuploads update the earliest matching chunk, including corrected billed quantity and dispatch metadata, rather than creating another chunk. Billing date, quantity, docket and transport are not identity fields.
- A different invoice or delivery number may create a distinct chunk. Preserve the legacy fallback for missing identifiers and existing receipt information; reject a correction below already received quantity. Do not reconcile existing duplicate rows or change database schema without separate approval.


## Parts Diary — branch shortage-to-order workflow (2026-12-14)

- The Parts Diary lives at `/parts/diary` under the current React app. Do not modify legacy root `index.html` for this feature.
- Each branch uses one shared daily shortage queue; entries retain their original entry date in Asia/Kolkata even when carried forward.
- Both STOCK and CUSTOMER requirements are supported. Physical shortage quantity and final order quantity are distinct.
- Branch users with existing New Order permission can create and convert diary entries. Other roles must not gain unintended order creation permissions.
- Unresolved requirements appear in Pending on later days without being copied as new entries.
- Diary order creation must remain idempotent and atomic: create existing `portal_orders` and `portal_order_items` together with `portal_parts_diary_allocations` through `portal_create_order_from_diary`. Do not mark a diary item converted merely on page navigation.
- Normal non-diary orders continue through the existing protected `create-order-action` workflow. Manager-first approval and original/edited quantity semantics are unchanged.
- Diary DB migration lives in `supabase/migrations/20261214_daily_parts_diary*.sql`. Android native implementation is on a separate Expo mobile branch.
- Never silently merge duplicate shortage entries or mix STOCK and CUSTOMER/machine-specific requirements in one order.
- See `docs/parts-diary-rollout-2026-12-14.md` for compatibility and rollback guidance.


## Parts Diary shared Jabalpur and row operations (2026-12-14)
- JABALPUR_BHL, JABALPUR_HL, JABALPUR_PARTS and WARRANTY **share one virtual daily diary** labeled "Jabalpur". Original entry.branch stays unchanged for audit and creating an order in its proper canonical branch. Other branches remain isolated.
- Branch users of these four branches can view the shared current/history/pending entries and add entries to their own originating branch. Authenticated viewers may read only.
- The entry creator, developer, admin and an authorized manager of that diary group may **edit** and **soft-delete** diary rows. Order-linked or resolved rows must never be deleted, and edits cannot lower shortage below covered qty. Always write through `portal_diary_update`; retain `portal_parts_diary_events` audit records.
- Authorized branch, manager, admin and developer users can initiate selected-row conversion to the existing New Order form. Use the existing idempotent atomic RPC; preserve per-branch order ownership, approval rules and allocation linking. Do not create a merged JABALPUR order branch.
- The diary part lookup now displays per latest uploaded stock snapshot: JABALPUR_PARTS available qty and all reporting branches total. It also shows (i) outstanding **pending-approval order qty** and (ii) **in-transit qty** from the protected `portal_get_in_transit_qty` routine. For the shared Jabalpur diary these pipeline quantities sum BHL, HL, Parts and Warranty. Don't conflate these with physical shortage, received qty or report inventory.
- Web UI and Expo Android diary must stay synchronized on these group permissions and calculations. Maintain compact form and action buttons with clearly legible contrast.

- 2026-12-15: WARRANTY is included in the JABALPUR virtual diary group (four locations). Keep WARRANTY as the real branch on its orders and entries. Query Jabalpur pipeline for all four; do not reclassify existing orders, inventory locations or other non-Jabalpur branches.


## 2026-12-15 — Parts Diary lookup: ES256 session JWT compatibility

- `diary-part-action` is invoked by both the website and Android app for Part Master suggestions and stock/pipeline details. Its auth gateway originally used `verify_jwt=true`, which rejected valid ES256 Supabase Auth access tokens with HTTP 401 before the handler ran.
- Its gateway setting is now scoped to `verify_jwt=false` **only for this function** in `supabase/config.toml`; the handler must always extract a Bearer token, verify it with `supabase.auth.getUser(accessToken)`, then check the active authorized `portal_profiles` row **before** creating/using the service-role client.
- Do not turn part lookup into an anonymous endpoint or expose service-role credentials. Keep original Part Master sources, Jabalpur/WARRANTY branch grouping, stock calculation and diary order/shortage writes unchanged. Verify signed-out 401 and authenticated lookup after releases.


## 2026-12-16 — Credit Dispatch payment before Accounts approval

- Add Payment is available on Pending Accounts Approval as well as Approved records for existing payment-authorized users, only with a positive outstanding balance. Preserve Saloni's verified cross-office exception; do not grant it to other branch users.
- Payment recording does not change approval status or approval flow version. Pending Manager Approval, correction, rejected and draft records are not newly eligible. Fully paid records retain their pending approval status until reviewed, but cannot receive further payments.
- Preserve review actions when a user is also eligible to record payment. Use existing payment and audit history and balance refresh; keep database policies aligned with the UI and service.

- 2026-12-17: The active original creator (exact `portal_credit_dispatches.created_by = portal_profiles.id`) may record payments on their own eligible records even if their current office differs or their current role is otherwise not payment-enabled. Retain existing role/office access, including SALONI, and all eligibility/balance checks. The existing database read, payment and event policies already authorize the active creator; do not grant blanket cross-office access or modify approval permissions.


### Portal 3D page artwork (2026-12-17)
Use the centralized `app/src/layouts/PageIcon.tsx` route registry for desktop/top/mobile page navigation. The two committed ZIP archives in `app/public` are the artwork source; `scripts/prepare-3d-icons.cjs` validates and extracts the 21 approved PNGs before dev/build. Preserve unique page artwork, existing route guards, badges and functional action icons. Unmapped subpages retain their existing icons until dedicated artwork is provided. Do not modify build-time navigation patch anchors for visual-only changes.


### Create New Order visual layout (2026-12-18)
The `/orders/new` page uses scoped `NewOrderPage.css` cyan/ice-blue styling, equal desktop cards and full-width Parts Builder. Customer Details must have no decorative artwork or reserved image area. Preserve machine lookup, part lookup, numeric quantities, DNP, comments, bulk upload, diary conversion and order submission. Search accepts exact part numbers through existing lookup; quantity steppers retain manual entry. Keep build-time patch anchors intact.


### Create New Order refinements (2026-12-18)
Use heading-only cards, centered table headings, ice-blue card and input backgrounds, a single outer search border with accessible focus, and internal up/down quantity arrows retaining manual entry. Optional instructions appear below the table and above footer actions. Page heading is 24px desktop/20px mobile with 64px minimum header height. Preserve build patch anchors and all existing order logic.


### New Order reference background correction (2026-12-18)
All three New Order cards use reference swatch #E8F4FA. Keep the footer and inner search input transparent; do not restore white backgrounds via legacy desktop positional selectors. Preserve button styling and all order behavior.


### New Order header and action pulse (2026-12-18)
Keep the New Order PageCard heading transparent. Apply a subtle 2.2s cyan shadow pulse only to Add Part, Add Item and Bulk Parts Upload; suppress it when disabled or reduced motion is requested. Do not animate Submit Order or change layout and business behavior.


### New Order white field layout (2026-12-18)
Use white page/cards and cyan action buttons, light cyan selected fields. Parts Builder repeats individually labeled fields per item, no separate table header. In Transit, Category and Value are read-only outputs; retain quantity arrows, lookup, comments, pulse and submission logic. The legacy 30D table heading patch is obsolete for this layout.


### New Order compact stacked cards (2026-12-18)
Supersedes earlier side-by-side layout: Order Setup, Customer Details and Parts Builder are full-width stacked cards. First two cards have four equal field columns on desktop, two on tablet and one on mobile. Use 6px outer PageCard padding, 8px card gaps, 12px field gaps and 12px card radius. Preserve texture, white cards, cyan actions and all order behavior.


## 2026-12-18 — Credit Dispatch approval KPI split

- Show separate Pending Accounts Approval and Pending Manager Approval KPI cards, each counting and filtering by the exact approval stage. Do not combine the two approval stages into one KPI.
- Accounts login defaults to Pending Accounts Approval; Manager login defaults to Pending Manager Approval after profile loading. Other roles default to Accounts stage and can select either KPI.
- Keep existing review permissions, payment actions, other KPIs, search, branch filtering and workflow statuses unchanged.

## 2026-12-18 — Credit Dispatch entry details and date range

- Desktop Credit Dispatch list shows Entry Details (creator's actual full name from portal_profiles, branch, and created date/time in India timezone) instead of Dispatch / Branch; remove standalone Created column and its toggle. Dispatch number remains accessible from full details.
- Remove the density/grid and clock toolbar icons; replace them with one Date Range filter with a single month calendar selecting inclusive From and To dates for created_at. Preserve other filters, search, actions, and approval logic.


### Frontier reference light palette (2026-12-18)
Use frontier-reference-palette.css for shared light-theme navy sidebar, teal selection, off-white page and cards, ocean teal primary actions. Colour-only changes; preserve geometry, artwork, textures, dark theme, disabled and semantic status colours, permissions and workflows. Do not add reference decorative waves or change navigation structure.


### Compact sidebar and reference contrast (2026-12-18)
Remove the obsolete 82px selected sidebar grid in portal-preferences.css; desktop tabs use the same 42px single-row flex geometry regardless of selection. Keep artwork and badges. Light theme uses white sidebar labels, navy headings and slate table text. Delayed VOR cards use distinct teal, blue, amber and red semantic tints; preserve counts, filters and card geometry. Do not override semantic status badges.


### Adaptive foreground contrast (2026-12-18)
Both portal themes use adaptiveForeground.ts and adaptive-foreground.css to correct insufficient foreground contrast against computed composited backgrounds, targeting 4.5:1 and preserving existing hue where possible. Recalculate on DOM/theme and interaction changes. Do not change backgrounds, layout, disabled controls, print tables or business logic. Gradient stops are approximated; image backgrounds require visual review. Use data-adaptive-ignore for deliberate exceptions.


### Complete dark theme and default (2026-12-18)
Default to dark when no valid saved pc-theme-preference exists; retain explicit light, dark and system preferences. Load complete-dark-theme.css after the shared palette to correct legacy white surfaces in dark mode, including sidebar, headers, New Order, tables, fields and profile menus. Preserve light reference appearance, geometry, artwork and workflows. Adaptive foreground remains active. Verify page-specific surfaces and semantic states in browser before claiming full coverage.


### Independent desktop scrolling (2026-12-18)
Desktop AppLayout uses pc-viewport-shell and independent-scroll.css to constrain the shell to the viewport, with separate sidebar navigation and main content scroll containers. Keep branding, collapse control, profile/footer and desktop header outside scroll areas. Contain scroll chaining; preserve mobile document scrolling, top navigation, theme colours and print layout. Verify route/back scroll restoration and nested tables in browser.


### Reports reference redesign (2026-12-18)
ReportsPage uses scoped ReportsPage.css for four KPI cards with existing transparent 3D artwork, compact borderless clickable summary rows and gradient progress bars. Preserve counts, normalization, filters, KPI actions, export, loading/error and theme preferences. Do not fabricate monthly growth. Verify visual appearance in both themes and mobile.


### Delayed VOR neutral cards (2026-12-18)
Use transparent summary and records/search/table container backgrounds, neutral grey labels and theme-aware black/light counts, cyan selected border only. Summary hover scales to 97% over 180ms, no continuous pulse; respect reduced motion. Preserve artwork, layout, bucket filtering, table semantics and status badges. Scoped selectors override legacy light and dark bucket palettes.


### Light sidebar mechanical texture (2026-12-18)
Supersedes the navy light-theme sidebar palette only. Use light-sidebar-texture.css loaded after global theme styles, with the original uploaded JPEG copied by Git blob to app/public/textures/sidebar-light.jpeg. White base, stationary proportion-preserving texture, transparent inactive links, dark labels, teal selected links with white labels, light brand/profile controls and red badges. Preserve dark/default theme, desktop geometry, independent scrolling, artwork, mobile/top navigation and permissions. Verify texture contrast and both themes in browser.


### Docket Scanner banner alignment (2026-12-18)
Use original hero JPEG with contain sizing and right-center alignment, retain minimum heights and left title. Pale banner fill and dark title preserve artwork contrast in both themes. Preserve camera artwork and scanning workflows. Verify fit in browser.


### Track Orders compact neutral records (2026-12-19)
Use uniform white light-theme and dark surface record backgrounds, retaining hover and semantic badges. Compact the filter header with 8px vertical padding and a desktop search column capped at 280px. KPI counts use normal 400 weight. Type/status badges reuse the idle 700ms pulse; red comment counts zoom at 1.2s. Respect reduced motion and preserve all filters, counts, workflow and build patch anchors. Verify both themes and mobile in browser.


### New Order builder actions (2026-12-19)
Remove the redundant footer Add Item button. Place Bulk Parts Upload immediately left of Add Part in the Parts Builder header, retaining the original file input, handler, disabled state and pulse. Add Part with empty search still adds a blank row. Footer retains total and Submit Order; preserve responsive layout and existing workflows.


### 2026-12-19 — New Order JCB industrial dark reference
The dark-pro Create New Order page uses a black/transparent industrial treatment scoped in `app/src/features/orders/NewOrderPage.css`: dark translucent cards with yellow metallic borders, yellow section icons/actions, dark readable fields and a JCB image header from existing `app/public/JCV.jpeg`. This is dark-theme-only; light-pro remains unchanged. Preserve all existing field placement, order submission, part/machine lookup, bulk upload, comments, totals, disabled states, and mobile layout. Do not replace the hero with the earlier Gemini image in dark mode. Verify desktop/mobile and both themes visually after deployment.


### Track Orders reference redesign (2026-12-19)
Use the supplied water-glass reference as the visual basis for `/orders/track`: faded existing mechanical texture in header/content, icon left of the single Track Orders heading (no secondary subtitle), filters aligned top-right on desktop, large Total KPI spanning two rows with all remaining existing status KPIs in a glass grid, and a translucent glass table. Do NOT add a separate table title (e.g. Order Records or Data Table); retain only existing table column headings. Preserve KPI click filtering, all status categories, normal-weight counts, badges and animations, sorting, row navigation, pagination, mobile responsiveness and dark theme. Build-time tracking patch anchors must remain intact.


### Track Orders KPI grid correction (2026-12-19)
The Track Orders KPI build patches wrap status cards in an outer `div[aria-label="Order status cards"]` and an inner flex strip. For the reference layout, apply the grid to the INNER strip: six equal desktop columns, Total in column one spanning two rows, remaining status cards flowing to the right. Do not modify the build-time source anchors or remove status categories. Use responsive 3/2-column grids on narrower screens, preserve KPI interactions, and verify generated output after prebuild.


### Track Orders compact 3D status cards and header (2026-12-19)
Desktop header order: existing approved `icons/3d/orders-track.png` illustration, Track Orders title, immediately adjacent search input, then status and date filters at right. Keep 44px filter/input height and fade the existing mechanical header texture to ~10% visibility. Desktop KPIs: all twelve cards including Other in exactly two rows of six equal cells; Total is a single standard-height cell, not a two-row span. KPI content order is existing approved 3D PNG artwork at left, status label in middle, normal-weight count at right. Preserve the generated KPI inner wrapper from build scripts and all filtering, statuses, animations, dark theme and mobile behaviour. The reference icon is a user-supplied visual; verify the existing orders-track artwork matches it before claiming pixel-perfect fidelity.


### Track Orders search focus, badge motion and header artwork (2026-12-19)
Keep search input beside Track Orders heading with transparent input fill. Do not synchronize `q` to the URL while search input has focus; sync on blur to avoid interrupting typing. Preserve external URL navigation and other filter state via the prebuild search persistence script. Status column badges animate gently at 1.5s, scale 1 to .98 and back, with reduced-motion support. Header uses a parcel/location-route motif based on the supplied reference; the SVG is an approximation and should be replaced with the exact transparent supplied artwork when an image upload path is available.


### Track Orders text-only status navigation (2026-12-19)
The latest explicit design supersedes prior Track Orders glass KPI/card requirements: use a single horizontally scrollable text-only tab row with no card/container backgrounds, borders, shadows, 3D icons or navigation arrows. Status labels show counts immediately beside them in parentheses. Tab order: Total, Pending, Processed, Issued, a subtle vertical divider, then Approved, Dispatched, Partially Dispatched, Received, Partially Received, Partially Issued, Rejected and Other. Selected tab uses red text and a red bottom underline. Preserve filtering, status dropdown synchronization, all twelve categories, keyboard focus, mobile swipe and dark mode. Keep search immediately after heading, transparent in normal/hover/focus/typing states, with status/date filters at right. The prebuild `apply-track-kpi-partial-status.cjs` script orders the generated KPI array; keep it idempotent.


### Track Orders follow-up corrections (2026-12-19)
The text-only KPI navigation must render each label and its count together on ONE line, both normal font weight, e.g. `Pending (53)`. Retain all 12 statuses, the existing scroll behavior and filtering, but remove the vertical divider entirely. The active tab has a YELLOW bottom underline (replacing red), with selected text styling retained. Remove all animation from Status-column badges, including hover, while retaining existing status colours. The Track Orders heading, search, status and date filters are an unboxed header row; search stays immediately beside heading and has transparent fill in normal/focused/typing states. Custom date range labels must truncate within the trigger and never overflow the filter; keep the complete range accessible as the trigger's title/aria-label. Check light and dark themes. Do not claim the live search-focus bug is resolved without browser verification.


### Track Orders tab underline and zoom responsiveness (2026-12-19)
The single-row text-only KPI navigation must show the yellow bottom underline ONLY for the active status (`data-active="true"`), including direct status-filter URLs. Inactive tabs have transparent bottom borders, including hover and focus. Keep counts inline and normal weight, no arrows or divider, and distribute available width with compact responsive spacing; allow horizontal scrolling when necessary at browser zoom. Type-column category pills (SOP, VOR, ZSPL, ZMAC, etc.) use normal font weight 400 while retaining their colours. Preserve the existing status filtering and page-level scroll isolation.


### Track Orders compact unboxed header (2026-12-19)
Latest explicit UI decision: remove the All Status dropdown from the Track Orders header entirely; status filtering remains via the existing scrollable status tabs and URL `?status=`. Show only the Track Orders heading/icon, a compact transparent search input immediately to its right, and a narrow date filter aligned to the far right. Remove the header's outer background, border, texture, radius and shadow. The final predev/prebuild script `app/scripts/apply-track-inline-header.cjs` transforms the generated Track Orders header after the existing patch chain, retaining search event handlers and the TrackDateFilter. Keep it idempotent and do not reintroduce duplicate date inputs or the status dropdown. Preserve responsive wrapping, search focus, light/dark contrast and existing filtering behaviour.
