import { useSlidingSearchPlaceholders } from '../components/ui/useSlidingSearchPlaceholders';
import { useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { RouteLoadRecovery } from '../components/ui/ChunkLoadRecovery';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  NotebookPen,
  ClockAlert,
  Database,
  FilePlus2,
  FileSignature,
  Home,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  PackageSearch,
  ScanLine,
  Settings,
  ShieldCheck,
  Truck,
  Upload,
  Users,
  Warehouse,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../auth/useAuth';
import { getOrderList } from '../services/orderList.service';
import { getTadaDispatches } from '../services/tada.service';
import { RoleAwareNav, type NavItem } from './RoleAwareNav';
import { MobileRoleNav } from './MobileRoleNav';
import { PortalHeader, type ThemePreference, type LayoutPreference } from './PortalHeader';
import './portal-preferences.css';
import './independent-scroll.css';


const navItems: NavItem[] = [
  { to: '/orders/new', label: 'New Order', icon: FilePlus2, desktopGroup: 'Orders', desktopOrder: 10 },
  { to: '/orders/track', label: 'Track Orders', icon: PackageSearch, desktopIcon: ListOrdered, desktopGroup: 'Orders', desktopOrder: 11 },
  { to: '/parts/diary', label: 'Parts Diary', icon: NotebookPen, desktopGroup: 'Orders', desktopOrder: 11.5 },
  { to: '/credit-dispatch', label: 'Credit Dispatch', icon: FileSignature, desktopIcon: Truck, desktopGroup: 'Operations', desktopOrder: 30 },
  { to: '/ta-da', label: 'TA/DA Bills', icon: ClipboardList, desktopGroup: 'Operations', desktopOrder: 31 },
  { to: '/orders/delayed-vor', label: 'Delayed VOR', icon: ClockAlert, desktopGroup: 'Orders', desktopOrder: 12 },
  { to: '/approvals/pending', label: 'Approvals', icon: ClipboardCheck, desktopGroup: 'Approvals', desktopOrder: 20 },
  { to: '/admin/approved', label: 'Admin', icon: Boxes, desktopLabel: 'Approved Orders', desktopIcon: ShieldCheck, desktopGroup: 'Approvals', desktopOrder: 21 },
  { to: '/parts/location-finder', label: 'Part Location', icon: MapPin, desktopLabel: 'Part Location Finder', desktopGroup: 'Inventory', desktopOrder: 40 },
  { to: '/manager/dashboard', label: 'Manager Dashboard', icon: LayoutDashboard, desktopGroup: 'Inventory', desktopOrder: 41 },
  { to: '/inventory', label: 'Inventory', icon: PackageSearch, desktopIcon: Warehouse, desktopGroup: 'Inventory', desktopOrder: 42 },
  { to: '/uploads', label: 'Uploads', icon: Upload, desktopGroup: 'Inventory', desktopOrder: 43 },
  { to: '/inventory/upload', label: 'Inventory Upload', icon: Boxes, desktopIcon: Database, desktopGroup: 'Inventory', desktopOrder: 44 },
  { to: '/reports', label: 'Reports', icon: Users, desktopIcon: BarChart3, desktopGroup: 'Insights', desktopOrder: 50 },
  { to: '/docket-scanner', label: 'Docket', icon: ScanLine, desktopLabel: 'Docket Scanner', desktopGroup: 'Operations', desktopOrder: 32 },
  { to: '/developer/workspace', label: 'Developer', icon: Settings, desktopGroup: 'Administration', desktopOrder: 60 },
];

function getDesktopPageTitle(pathname: string, items: NavItem[]) {
  if (pathname.startsWith('/approvals/review/')) return 'Approval Review';
  if (pathname === '/orders/new') return 'Create New Order';
  if (/^\/orders\/[^/]+$/.test(pathname)) return 'Order Details';
  if (pathname === '/parts/location-finder/manage') return 'Manage Part Location';
  if (pathname.startsWith('/credit-dispatch/reports')) return 'Credit Dispatch Reports';
  if (pathname.startsWith('/credit-dispatch/aging')) return 'Credit Aging';
  if (pathname.startsWith('/credit-dispatch/customers')) return 'Credit Customers';
  if (pathname.startsWith('/ta-da/')) return pathname === '/ta-da/new' ? 'New TA/DA Dispatch' : 'TA/DA Dispatch';

  const match = [...items]
    .filter((item) => item.to === pathname || (item.to !== '/' && pathname.startsWith(`${item.to}/`)))
    .sort((left, right) => right.to.length - (left.to.length))[0];

  return match?.desktopLabel ?? match?.label ?? 'Parts Connect Portal';
}

export function AppLayout() {
  useSlidingSearchPlaceholders();
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useAuth();
  const isCreditDispatchListPage = location.pathname === '/credit-dispatch';
  const isAdmin = profile?.role === 'admin';
  const isManager = (profile?.role === 'manager' || profile?.role === 'director');
  const isAccounts = profile?.role === 'accounts';
  const isDeveloper = profile?.role === 'developer';
  const normalizedBranch = (profile?.branch ?? '').trim().replace(/\s+/g, '_').toUpperCase();
  const isJabalpurParts = normalizedBranch === 'JABALPUR_PARTS';
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  // Restore the user's explicit theme choice across refreshes and new sessions.
  const [theme, setTheme] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem('pc-theme-preference');
    return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'dark';
  });
  const [layout, setLayout] = useState<LayoutPreference>(() => localStorage.getItem('pc-layout-preference') === 'top' ? 'top' : 'sidebar');
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const darkMode = theme === 'dark' || (theme === 'system' && systemDark);
  const changeTheme = (value: ThemePreference) => { setTheme(value); localStorage.setItem('pc-theme-preference', value); };
  const changeLayout = (value: LayoutPreference) => { setLayout(value); localStorage.setItem('pc-layout-preference', value); };


  const adminCounterQuery = useQuery({
    queryKey: ['admin-approved-orders-nav-counter'],
    queryFn: getOrderList,
    enabled: isAdmin || isManager,
    refetchInterval: 60_000,
    staleTime: 45_000,
  });

  const tadaCounterQuery = useQuery({
    queryKey: ['tada-dispatches', 'nav-counter'],
    queryFn: getTadaDispatches,
    enabled: isManager || isAccounts || isDeveloper,
    refetchInterval: 60_000,
    staleTime: 45_000,
  });

  const approvedOrdersCount = (adminCounterQuery.data ?? []).filter((order) => order.status === 'approved').length;
  const managerApprovalCount = (adminCounterQuery.data ?? []).filter((order) => `${order.status} ${order.approval_status}`.toLowerCase().replace(/[^a-z]/g, '').includes('pendingmanagerapproval')).length;
  const tadaDispatches = tadaCounterQuery.data ?? [];
  const managerTadaCount = tadaDispatches.filter((item) => item.status === 'AWAITING_HQ_RECEIPT').length;
  const accountsTadaCount = tadaDispatches.filter((item) => ['AWAITING_ACCOUNTS_RECEIPT', 'PARTIALLY_RECEIVED_HQ'].includes(item.status)).length;
  const developerTadaCount = managerTadaCount + accountsTadaCount;

  const roleNavItems = useMemo(
    () => navItems.map((item) => {
      if (isAdmin && item.to === '/') return { ...item, label: 'Approved Orders', desktopLabel: 'Approved Orders', badge: approvedOrdersCount };
      if (isManager && item.to === '/approvals/pending') return { ...item, badge: managerApprovalCount };
      if (item.to === '/ta-da' && isManager && managerTadaCount > 0) return { ...item, badge: managerTadaCount };
      if (item.to === '/ta-da' && isAccounts && accountsTadaCount > 0) return { ...item, badge: accountsTadaCount };
      if (item.to === '/ta-da' && isDeveloper && developerTadaCount > 0) return { ...item, badge: developerTadaCount };
      return item;
    }),
    [accountsTadaCount, approvedOrdersCount, developerTadaCount, isAccounts, isAdmin, isDeveloper, isManager, managerApprovalCount, managerTadaCount],
  );

  const visibleRoleNavItems = useMemo(
    () => roleNavItems.filter((item) => item.to !== '/parts/location-finder' || isJabalpurParts || profile?.role === 'director'),
    [isJabalpurParts, profile?.role, roleNavItems],
  );

  const desktopPageTitle = useMemo(
    () => getDesktopPageTitle(location.pathname, visibleRoleNavItems),
    [location.pathname, visibleRoleNavItems],
  );

  const breadcrumbItems = useMemo(() => {
    const path = location.pathname;
    if (path === '/') return [];
    const parentRoutes: Array<[string, string, string]> = [
      ['/credit-dispatch/customers/ledger', 'Credit Customers', '/credit-dispatch/customers'],
      ['/credit-dispatch/customers/aging', 'Credit Customers', '/credit-dispatch/customers'],
      ['/credit-dispatch/customers', 'Credit Dispatch', '/credit-dispatch'],
      ['/credit-dispatch/reports', 'Credit Dispatch', '/credit-dispatch'],
      ['/credit-dispatch/', 'Credit Dispatch', '/credit-dispatch'],
      ['/orders/', 'Orders', '/orders/track'],
      ['/approvals/review/', 'Approvals', '/approvals/pending'],
      ['/parts/location-finder/manage', 'Part Location', '/parts/location-finder'],
      ['/ta-da/', 'TA/DA Bills', '/ta-da'],
    ];
    const parent = parentRoutes.find(([prefix]) => path.startsWith(prefix));
    const result = parent && parent[2] !== path ? [{ label: parent[1], to: parent[2] }] : [];
    return [...result, { label: desktopPageTitle }];
  }, [location.pathname, desktopPageTitle]);

  const actionAlerts = [
    ...(isAdmin && approvedOrdersCount > 0 ? [{ label: 'Approved orders awaiting processing', count: approvedOrdersCount, to: '/admin/approved' }] : []),
    ...(isManager && managerApprovalCount > 0 ? [{ label: 'Pending manager approvals', count: managerApprovalCount, to: '/approvals/pending' }] : []),
    ...((isManager || isAccounts || isDeveloper) && (isManager ? managerTadaCount : isAccounts ? accountsTadaCount : developerTadaCount) > 0 ? [{ label: 'TA/DA pending action', count: isManager ? managerTadaCount : isAccounts ? accountsTadaCount : developerTadaCount, to: '/ta-da' }] : []),
  ];

  async function handleSignOut() {
    await supabase.auth.signOut();
    navigate('/login', { replace: true });
  }

  return (
    <div data-theme={darkMode ? "dark-pro" : "light-pro"} data-layout={layout} className="pc-app min-h-screen bg-[#111827] text-pc-text">
      <div className="pc-viewport-shell flex min-h-screen items-start">
        <aside data-collapsed={isSidebarCollapsed ? 'true' : 'false'} className={`${isSidebarCollapsed ? 'w-16' : 'w-56'} pc-sidebar ${layout === 'top' ? '!hidden' : ''} hidden shrink-0 border-r border-[#263244] bg-[#0b1020] p-2 transition-all duration-200 lg:flex lg:flex-col`}>
          <div className="pc-sidebar-brand flex items-center gap-2">
            {isSidebarCollapsed ? (
              <button type="button" className="pc-sidebar-toggle group relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-transparent transition-colors hover:border-[#263244] hover:bg-[#263244] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500" onClick={() => setIsSidebarCollapsed(false)} aria-label="Open sidebar" aria-expanded={false}>
                <img src="/PCLOGO.png" alt="" className="h-7 w-7 object-contain transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0" />
                <PanelLeftOpen className="pointer-events-none absolute h-4 w-4 text-[#d8e3ee] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" /><span role="tooltip" className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#101827] px-3 py-2 text-xs font-semibold text-white opacity-0 shadow-xl group-hover:opacity-100 group-focus-visible:opacity-100">Open sidebar</span>
              </button>
            ) : (
              <>
                <img src="/PCLOGO.png" alt="Parts Connect logo" className="h-7 w-7 shrink-0 object-contain p-0.5" />
                <div className="min-w-0 flex-1"><p className="pc-sidebar-brand-title truncate">Parts Connect</p></div>
                <button type="button" className="pc-sidebar-toggle group relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#263244] text-[#d8e3ee] transition-colors hover:bg-[#263244] hover:text-white" onClick={() => setIsSidebarCollapsed(true)} aria-label="Close sidebar" aria-expanded={true}><PanelLeftClose className="h-4 w-4" /><span role="tooltip" className="pointer-events-none absolute right-full top-1/2 z-50 mr-2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#101827] px-3 py-2 text-xs font-semibold text-white opacity-0 shadow-xl group-hover:opacity-100 group-focus-visible:opacity-100">Close sidebar</span></button>
              </>
            )}
          </div>
          <div className="pc-sidebar-nav-scroll min-h-0 flex-1 overflow-y-auto"><RoleAwareNav items={visibleRoleNavItems} role={profile?.role} collapsed={isSidebarCollapsed} /></div>
          <div className="pc-sidebar-footer mt-2 space-y-1.5"><button type="button" className={`pc-sidebar-signout flex h-8 w-full items-center rounded-md border border-[#263244] px-2 text-xs font-bold ${isSidebarCollapsed ? 'justify-center' : 'gap-2'}`} onClick={handleSignOut} title={isSidebarCollapsed ? 'Sign Out' : undefined}><LogOut className="h-3.5 w-3.5 shrink-0" />{!isSidebarCollapsed ? <span>Sign Out</span> : null}</button></div>
        </aside>

        <main className="pc-main flex min-h-screen min-w-0 flex-1 flex-col">
          <header className="pc-mobile-header sticky top-0 z-30 border-b border-slate-200 bg-white px-3 py-2 lg:hidden">
            <PortalHeader crumbs={breadcrumbItems} name={profile?.fullName ?? 'User'} role={profile?.role ?? 'role'} branch={profile?.branch ?? 'branch'} alerts={actionAlerts} onSignOut={handleSignOut} theme={theme} onThemeChange={changeTheme} layout={layout} onLayoutChange={changeLayout} />
          </header>
          <header className="pc-desktop-header sticky top-0 z-30 hidden border-b border-slate-200 bg-white px-4 py-2.5 lg:flex">
            <PortalHeader crumbs={breadcrumbItems} name={profile?.fullName ?? 'User'} role={profile?.role ?? 'role'} branch={profile?.branch ?? 'branch'} alerts={actionAlerts} onSignOut={handleSignOut} theme={theme} onThemeChange={changeTheme} layout={layout} onLayoutChange={changeLayout} />
          </header>
          {layout === 'top' && <div className="pc-top-nav hidden border-b border-slate-200 bg-white px-3 lg:block"><RoleAwareNav items={visibleRoleNavItems} role={profile?.role} /></div>}
          <MobileRoleNav items={visibleRoleNavItems} role={profile?.role} />
          <div data-credit-dispatch-list={isCreditDispatchListPage ? 'true' : undefined} className="pc-content flex min-h-0 flex-1 flex-col px-0 pt-1.5 pb-24 sm:pt-2 lg:pt-2 lg:pb-2"><RouteLoadRecovery><Outlet /></RouteLoadRecovery></div>
        </main>
      </div>
    </div>
  );
}
