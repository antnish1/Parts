// Load only the route a user is about to visit. Never fetch protected page data here.
const routeModules = import.meta.glob('../features/**/*Page.tsx');
const routeFiles: Record<string, string> = {
  '/orders/new': '../features/orders/NewOrderPage.tsx',
  '/orders/track': '../features/tracking/TrackOrdersPage.tsx',
  '/parts/diary': '../features/parts-diary/PartsDiaryPage.tsx',
  '/orders/delayed-vor': '../features/tracking/DelayedVorPage.tsx',
  '/orders/pending-issue': '../features/tracking/PendingIssueOrdersPage.tsx',
  '/approvals/pending': '../features/approvals/ApprovalsPage.tsx',
  '/admin/approved': '../features/admin/AdminPage.tsx',
  '/manager/dashboard': '../features/manager/ManagerDashboardPage.tsx',
  '/inventory': '../features/manager/ManagerDashboardPage.tsx',
  '/uploads': '../features/uploads/UploadsPage.tsx',
  '/inventory/upload': '../features/inventory/InventoryUploadPage.tsx',
  '/reports': '../features/reports/ReportsPage.tsx',
  '/docket-scanner': '../features/docket/DocketScannerPage.tsx',
  '/credit-dispatch': '../features/credit-dispatch/CreditDispatchListPage.tsx',
  '/credit-dispatch/new': '../features/credit-dispatch/NewCreditDispatchPage.tsx',
  '/credit-dispatch/customers': '../features/credit-dispatch/CreditCustomersPage.tsx',
  '/credit-dispatch/reports': '../features/credit-dispatch/RequestReportsPage.tsx',
  '/ta-da': '../features/tada/TadaTrackingPage.tsx',
  '/ta-da/new': '../features/tada/TadaNewDispatchV2Page.tsx',
  '/parts/location-finder': '../features/part-location/PartLocationFinderPage.tsx',
  '/developer/workspace': '../features/developer/DeveloperWorkspacePage.tsx',
};
const requested = new Set<string>();
export function preloadPortalRoute(path: string) {
  if (requested.has(path) || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  const load = routeModules[routeFiles[path]];
  if (!load) return;
  requested.add(path);
  void load().catch(() => requested.delete(path));
}
