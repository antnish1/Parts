export type UserRole = 'branch' | 'admin' | 'super' | 'manager' | 'director' | 'viewer' | 'developer' | 'hq' | 'accounts';

export type UserProfile = { id: string; fullName: string; branch: string; role: UserRole; isActive: boolean; };

export const roleHomePath: Record<UserRole, string> = {
  branch: '/orders/new', admin: '/admin/approved', super: '/approvals/pending', manager: '/approvals/pending', director: '/approvals/pending',
  viewer: '/orders/track', developer: '/developer/workspace', hq: '/', accounts: '/ta-da',
};

function isOrderWorkspace(path: string) {
  if (path === '/orders/new') return false;
  return path.startsWith('/orders/track') || path.startsWith('/orders/pending-issue') || /^\/orders\/[^/]+$/.test(path);
}
function isInventoryWorkspace(path: string) { return path.startsWith('/inventory'); }
function isDocketWorkspace(path: string) { return path.startsWith('/docket-scanner'); }
function isUploadsWorkspace(path: string) { return path.startsWith('/uploads'); }
function isCreditDispatchWorkspace(path: string) { return path.startsWith('/credit-dispatch'); }
function isInstallationWorkspace(path: string) { return path.startsWith('/installations'); }
function isTadaWorkspace(path: string) { return path === '/ta-da' || path.startsWith('/ta-da/'); }
function isPartLocationWorkspace(path: string) { return path === '/parts/location-finder' || path.startsWith('/parts/location-finder/'); }

export function canAccessRoute(role: UserRole, path: string) {
  if (path === '/') return true;
  if (path === '/parts/diary') return ['branch','admin','director','developer','manager','super','viewer'].includes(role);
  // Directors may navigate every portal module; server-side authorization remains enforced.
  if (role === 'director') return !path.startsWith('/reports');
  if (path === '/parts/location-finder/manage') return ['manager', 'director', 'admin', 'developer'].includes(role);
  if (isPartLocationWorkspace(path)) return role !== 'accounts';
  if (isTadaWorkspace(path)) return ['branch', 'manager', 'director', 'hq', 'developer', 'accounts'].includes(role);
  if (isCreditDispatchWorkspace(path)) {
    if (path === '/credit-dispatch/new') return role === 'branch';
    if (/^\/credit-dispatch\/[^/]+\/edit$/.test(path)) return role === 'branch';
    return ['branch', 'accounts', 'manager', 'director', 'admin', 'developer', 'super'].includes(role);
  }
  if (role === 'accounts') return false;
  if (isInstallationWorkspace(path)) return true;
  if (path === '/orders/delayed-vor') return true;
  if (path === '/orders/pending-issue') return ['branch', 'admin', 'manager', 'director', 'developer', 'hq'].includes(role);
  if (role === 'hq') return false;
  if (/^\/orders\/[^/]+\/correct$/.test(path)) return ['manager', 'director', 'developer'].includes(role);
  if (path === '/orders/new') return ['branch','manager','admin','developer'].includes(role);
  if (isUploadsWorkspace(path)) return ['admin', 'manager', 'director', 'developer'].includes(role);
  // Manager inventory viewing is separate from restricted inventory-upload actions.
  if (path === '/inventory') return ['manager', 'director', 'developer'].includes(role);
  if (isInventoryWorkspace(path)) return role === 'developer';
  if (role === 'developer') return true;
  if (path.startsWith('/developer')) return false;
  if (role === 'viewer') return isOrderWorkspace(path) || path.startsWith('/reports');
  if (role === 'branch') return path.startsWith('/orders') || isDocketWorkspace(path);
  if (role === 'admin') return path.startsWith('/admin') || isOrderWorkspace(path) || isDocketWorkspace(path) || path.startsWith('/reports');
  if (role === 'super') return path.startsWith('/approvals') || isOrderWorkspace(path) || isDocketWorkspace(path) || path.startsWith('/reports');
  if (role === 'manager' || role === 'director') return path.startsWith('/manager') || path.startsWith('/approvals') || isOrderWorkspace(path) || isDocketWorkspace(path) || path.startsWith('/reports');
  return false;
}
