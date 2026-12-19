import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronRight, Expand, Home, LogOut, Minimize, UserRound, X, Monitor, Sun, Moon, PanelLeft, PanelTop } from 'lucide-react';
import { Link } from 'react-router-dom';

type Crumb = { label: string; to?: string };
type Alert = { label: string; count: number; to: string };
export type ThemePreference = 'system' | 'light' | 'dark';
export type LayoutPreference = 'sidebar' | 'top';
type Props = {
  crumbs: Crumb[];
  name: string;
  role: string;
  branch: string;
  alerts: Alert[];
  onSignOut: () => void;
  theme: ThemePreference;
  onThemeChange: (value: ThemePreference) => void;
  layout: LayoutPreference;
  onLayoutChange: (value: LayoutPreference) => void;
};

export function PortalHeader({ crumbs, name, role, branch, alerts, onSignOut, theme, onThemeChange, layout, onLayoutChange }: Props) {
  const [fullscreen, setFullscreen] = useState(false);
  const [menu, setMenu] = useState<'profile' | 'notifications' | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const count = alerts.reduce((total, alert) => total + alert.count, 0);
  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!profileMenuRef.current?.contains(target)) {
        setMenu((current) => current === 'profile' ? null : current);
        setShowDetails(false);
      }
      if (!rootRef.current?.contains(target)) setMenu(null);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMenu(null); setShowDetails(false); }
    };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', onEscape);
    sync();
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', onEscape);
    };
  }, []);
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* Browser policy may deny fullscreen; keep state in sync with the browser. */ }
  }
  const initial = (name.trim().charAt(0) || 'U').toUpperCase();
  return <div ref={rootRef} className="relative flex w-full min-w-0 items-center justify-between gap-2">
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 overflow-hidden text-xs font-semibold text-slate-500 sm:gap-2">
      <Link to="/" className="flex shrink-0 items-center gap-1.5 hover:text-[#173c70]" aria-label="Home"><Home className="h-4 w-4" /><span className="hidden sm:inline">Home</span></Link>
      {crumbs.map((crumb, index) => <span key={index} className="flex min-w-0 items-center gap-1.5 sm:gap-2">
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        {crumb.to ? <Link to={crumb.to} className="truncate hover:text-[#173c70]">{crumb.label}</Link> : <span aria-current="page" className="truncate font-bold text-[#173c70]">{crumb.label}</span>}
      </span>)}
    </nav>
    <div className="flex shrink-0 items-center gap-2">
      <div role="group" aria-label="Theme selection" className="flex shrink-0 items-center gap-1">
        <button type="button" aria-label="Light theme" title="Light theme" aria-pressed={theme === 'light'} onClick={() => onThemeChange('light')} className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${theme === 'light' ? 'border-amber-400 bg-amber-100 text-amber-800 shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'}`}>
          <Sun className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" aria-label="Dark theme" title="Dark theme" aria-pressed={theme === 'dark'} onClick={() => onThemeChange('dark')} className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${theme === 'dark' ? 'border-slate-500 bg-slate-800 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'}`}>
          <Moon className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <button type="button" onClick={toggleFullscreen} className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:inline-flex" title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
        {fullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Expand className="h-3.5 w-3.5" />}
        {fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
      </button>
      <div className="relative">
        <button type="button" aria-label="Notifications" aria-expanded={menu === 'notifications'} onClick={() => setMenu(menu === 'notifications' ? null : 'notifications')} className="relative rounded-lg p-2 text-slate-700 hover:bg-slate-100">
          <Bell className="h-5 w-5" />{count > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500" />}
        </button>
        {menu === 'notifications' && <div className="absolute right-0 top-full z-50 mt-3 w-[min(340px,calc(100vw-24px))] rounded-2xl border border-slate-200 bg-white p-3 text-slate-800 shadow-xl">
          <div className="mb-2 flex items-center justify-between"><strong className="text-sm">Action alerts</strong><button type="button" aria-label="Close notifications" onClick={() => setMenu(null)}><X className="h-4 w-4" /></button></div>
          {alerts.filter(alert => alert.count > 0).length ? alerts.filter(alert => alert.count > 0).map(alert => <Link key={alert.to} to={alert.to} onClick={() => setMenu(null)} className="flex items-center justify-between rounded-lg px-2 py-2 text-xs hover:bg-slate-50"><span>{alert.label}</span><span className="rounded-full bg-blue-50 px-2 py-0.5 font-bold text-blue-700">{alert.count}</span></Link>) : <p className="py-3 text-xs text-slate-500">No pending action alerts.</p>}
          <p className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-400">Shows existing role-based action counts, not a new message inbox.</p>
        </div>}
      </div>
      <div className="h-6 w-px bg-slate-200" />
      <div ref={profileMenuRef} className="relative">
        <button type="button" aria-label="Open profile menu" aria-expanded={menu === 'profile'} onClick={() => { setShowDetails(false); setMenu((current) => current === 'profile' ? null : 'profile'); }} className="flex h-9 w-9 items-center justify-center rounded-full bg-[#6038e8] text-sm font-bold text-white shadow-sm ring-2 ring-white">{initial}</button>
        {menu === 'profile' && <div className="absolute right-0 top-full z-50 mt-3 w-[min(350px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-xl">
          <div className="flex items-center gap-3 p-4"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#6038e8] font-bold text-white">{initial}</div><div className="min-w-0"><p className="truncate text-sm font-bold">{name}</p><p className="truncate text-xs text-slate-500">{role} · {branch}</p><button type="button" className="mt-1 text-xs text-blue-600 hover:underline" onClick={() => setShowDetails(!showDetails)}>{showDetails ? 'Hide user details' : 'View user details'}</button></div></div>
          {showDetails && <div className="border-t border-slate-100 bg-slate-50 px-4 py-3 text-xs"><p><strong>Role:</strong> {role}</p><p className="mt-1"><strong>Office:</strong> {branch}</p></div>}
          <button type="button" onClick={() => setShowDetails(!showDetails)} className="flex w-full items-center justify-between border-t border-slate-100 px-4 py-3 text-left text-sm hover:bg-slate-50"><span className="flex items-center gap-2"><UserRound className="h-4 w-4" />Profile & account</span><ChevronRight className="h-4 w-4" /></button>
          <div className="border-t border-slate-100 px-4 py-3">
            <div className="mb-2 flex items-center justify-between gap-2"><span className="text-xs font-semibold">Theme</span><div role="group" aria-label="Theme preference" className="flex rounded-lg bg-slate-100 p-1">
              {([{ value: 'system', Icon: Monitor }, { value: 'light', Icon: Sun }, { value: 'dark', Icon: Moon }] as const).map(({ value, Icon }) => <button key={value} type="button" title={value} aria-label={value + ' theme'} aria-pressed={theme === value} onClick={() => onThemeChange(value)} className={`rounded-md p-1.5 ${theme === value ? 'bg-white text-[#6038e8] shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}><Icon className="h-4 w-4" /></button>)}
            </div></div>
            <p className="mb-2 text-xs font-semibold text-slate-600">Appearance & layout</p>
            <div role="group" aria-label="Navigation layout" className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={layout === 'sidebar'} onClick={() => onLayoutChange('sidebar')} className={`flex items-center justify-center gap-2 rounded-lg border px-2 py-2 text-xs font-semibold ${layout === 'sidebar' ? 'border-[#6038e8] bg-violet-50 text-[#6038e8]' : 'border-slate-200 text-slate-600'}`}><PanelLeft className="h-4 w-4" />Sidebar</button>
              <button type="button" aria-pressed={layout === 'top'} onClick={() => onLayoutChange('top')} className={`flex items-center justify-center gap-2 rounded-lg border px-2 py-2 text-xs font-semibold ${layout === 'top' ? 'border-[#6038e8] bg-violet-50 text-[#6038e8]' : 'border-slate-200 text-slate-600'}`}><PanelTop className="h-4 w-4" />Top Menu</button>
            </div>
          </div>
          <button type="button" onClick={onSignOut} className="flex w-full items-center justify-between border-t border-slate-100 px-4 py-3 text-sm font-semibold text-red-600 hover:bg-red-50"><span>Logout</span><LogOut className="h-4 w-4" /></button>
        </div>}
      </div>
    </div>
  </div>;
}
