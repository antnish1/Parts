import { PageIcon } from './PageIcon';
import { preloadPortalRoute } from '../routes/preloadPortalRoute';
import { Fragment, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { canAccessRoute, type UserRole } from '../auth/roleGuards';

export type NavChild = {
  to: string;
  label: string;
};

export type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  desktopLabel?: string;
  desktopIcon?: LucideIcon;
  desktopGroup?: string;
  desktopOrder?: number;
  children?: NavChild[];
};

type RoleAwareNavProps = {
  items: NavItem[];
  role?: UserRole;
  collapsed?: boolean;
};

function shouldShowRoute(role: UserRole | undefined, to: string) {
  if (role === 'admin' && to.startsWith('/admin')) return false;
  if (role === 'super' && to.startsWith('/approvals')) return false;
  return role ? canAccessRoute(role, to) : true;
}

function shouldShowNavItem(role: UserRole | undefined, item: NavItem) {
  if (item.children?.length) return item.children.some((child) => shouldShowRoute(role, child.to));
  return shouldShowRoute(role, item.to);
}

function isChildRouteActive(to: string, pathname: string) {
  // Order details and correction are reached from Track Orders, but use /orders/:id.
  // Keep Track Orders selected instead of leaving the sidebar without an active item.
  if (to === '/orders/track' && /^\/orders\/(?!new(?:\/|$)|track(?:\/|$))[^/]+(?:\/.*)?$/.test(pathname)) return true;
  if (to === '/installations') {
    return pathname === '/installations' || (pathname.startsWith('/installations/') && !pathname.startsWith('/installations/invoices'));
  }
  return pathname === to || pathname.startsWith(`${to}/`);
}

function SubmenuItem({ item, role, collapsed, activeTo }: { item: NavItem; role?: UserRole; collapsed: boolean; activeTo?: string }) {
  const Icon = item.desktopIcon ?? item.icon;
  const label = item.desktopLabel ?? item.label;
  const children = (item.children ?? []).filter((child) => shouldShowRoute(role, child.to));
  const childActive = children.some((child) => child.to === activeTo);
  const [open, setOpen] = useState(childActive);

  useEffect(() => {
    if (childActive) setOpen(true);
  }, [childActive]);

  if (collapsed) {
    const destination = children[0]?.to ?? item.to;
    return <Link
      to={destination}
      onMouseEnter={() => preloadPortalRoute(destination)}
      onFocus={() => preloadPortalRoute(destination)}
      title={undefined}
      data-sidebar-tooltip={label}
      aria-current={childActive ? 'page' : undefined}
      className={`pc-nav-link pc-sidebar-tab relative flex items-center justify-center rounded-md px-2 py-1 text-xs font-extrabold transition ${childActive ? 'bg-[#82C8E5] text-[#000080]' : 'text-[#d8e3ee] hover:bg-[#263244] hover:text-white'}`}
    >
      <PageIcon route={item.to} label={label} fallback={Icon} className="h-5 w-5" />
      {typeof item.badge === 'number' ? <span className="pc-nav-badge absolute right-1 top-1 h-2 w-2 rounded-full bg-[#dc2626]" /> : null}
    </Link>;
  }

  return <div className="space-y-0.5">
    <button
      type="button"
      onClick={() => setOpen((value) => !value)}
      className={`pc-nav-link pc-sidebar-tab relative flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-extrabold transition text-[#d8e3ee] hover:bg-[#263244] hover:text-white`}
      aria-expanded={open}
    >
      <PageIcon route={item.to} label={label} fallback={Icon} className="h-5 w-5" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {typeof item.badge === 'number' ? <span className="pc-nav-badge rounded-full bg-[#dc2626] px-1.5 py-0.5 text-[10px] font-black leading-none text-white shadow-sm">{item.badge}</span> : null}
      {open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
    </button>
    {open ? <div className="ml-5 space-y-0.5 border-l border-[#314158] pl-2">
      {children.map((child) => {
        const active = child.to === activeTo;
        return <Link
          key={child.to}
          to={child.to}
          onMouseEnter={() => preloadPortalRoute(child.to)}
          onFocus={() => preloadPortalRoute(child.to)}
          aria-current={active ? 'page' : undefined}
          className={`pc-nav-submenu-link block rounded-md px-2 py-1.5 text-[11px] font-bold transition ${active ? 'bg-white' : 'hover:bg-[#263244]'}`}
        >{child.label}</Link>;
      })}
    </div> : null}
  </div>;
}

export function RoleAwareNav({ items, role, collapsed = false }: RoleAwareNavProps) {
  const { pathname } = useLocation();
  const [tooltip, setTooltip] = useState<{ label: string; top: number; left: number } | null>(null);
  const showTooltip = (event: React.MouseEvent<HTMLElement>, label: string) => {
    if (!collapsed) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({ label, top: rect.top + rect.height / 2, left: rect.right + 8 });
  };
  const visibleItems = items
    .filter((item) => shouldShowNavItem(role, item))
    .sort((left, right) => (left.desktopOrder ?? 999) - (right.desktopOrder ?? 999));

  const activeTo = visibleItems.flatMap((item) => item.children?.length
    ? item.children.filter((child) => shouldShowRoute(role, child.to))
    : [item])
    .filter((item) => isChildRouteActive(item.to, pathname))
    .sort((left, right) => right.to.length - left.to.length)[0]?.to;

  return (
    <>
    <nav className="pc-nav mt-1.5 space-y-0.5" onMouseLeave={() => setTooltip(null)} onFocusCapture={(event) => { const el = (event.target as HTMLElement).closest<HTMLElement>('[data-sidebar-tooltip]'); if (el && collapsed) { const rect = el.getBoundingClientRect(); setTooltip({ label: el.dataset.sidebarTooltip ?? '', top: rect.top + rect.height / 2, left: rect.right + 8 }); } }} onBlurCapture={() => setTooltip(null)} onMouseOver={(event) => { const el = (event.target as HTMLElement).closest<HTMLElement>('[data-sidebar-tooltip]'); if (el && collapsed) { const rect = el.getBoundingClientRect(); setTooltip({ label: el.dataset.sidebarTooltip ?? '', top: rect.top + rect.height / 2, left: rect.right + 8 }); } }}>
      {visibleItems.map((item) => {
        const Icon = item.desktopIcon ?? item.icon;
        const label = item.desktopLabel ?? item.label;

        return (
          <Fragment key={item.to}>
            {item.children?.length ? <SubmenuItem item={item} role={role} collapsed={collapsed} activeTo={activeTo} /> : <Link
              to={item.to}
              onMouseEnter={() => preloadPortalRoute(item.to)}
              onFocus={() => preloadPortalRoute(item.to)}
              title={undefined}
              data-sidebar-tooltip={collapsed ? label : undefined}
              aria-current={item.to === activeTo ? 'page' : undefined}
              className={
                `pc-nav-link pc-sidebar-tab relative flex items-center rounded-md px-2 py-1 text-xs font-extrabold transition ${collapsed ? 'justify-center gap-0' : 'gap-2'} ${
                  item.to === activeTo ? 'pc-sidebar-tab-selected bg-[#82C8E5] text-[#000080]' : 'text-[#d8e3ee] hover:bg-[#263244] hover:text-white'
                }`
              }
            >
              <PageIcon route={item.to} label={label} fallback={Icon} className="h-5 w-5" />
              {!collapsed ? <span className="min-w-0 flex-1 truncate">{label}</span> : null}
              {typeof item.badge === 'number' && !collapsed ? <span className="pc-nav-badge rounded-full bg-[#dc2626] px-1.5 py-0.5 text-[10px] font-black leading-none text-[#ffffff] shadow-sm">{item.badge}</span> : null}
              {typeof item.badge === 'number' && collapsed ? <span className="pc-nav-badge absolute right-1 top-1 h-2 w-2 rounded-full bg-[#dc2626]" /> : null}
            </Link>}
          </Fragment>
        );
      })}
    </nav>
    {collapsed && tooltip ? createPortal(<div role="tooltip" className="pointer-events-none fixed z-[9999] -translate-y-1/2 whitespace-nowrap rounded-lg bg-[#101827] px-3 py-2 text-xs font-semibold text-white shadow-xl" style={{ top: tooltip.top, left: tooltip.left }}>{tooltip.label}</div>, document.body) : null}
    </>
  );
}
