import { useLocation } from 'react-router-dom';
import './page-skeleton.css';

export type SkeletonVariant = 'table' | 'dashboard' | 'form' | 'detail' | 'modal';
type Variant = SkeletonVariant;
function chooseVariant(path: string): Variant {
  if (/\/new$|\/correct$|\/upload$|\/manage$/.test(path)) return 'form';
  if (/dashboard|workspace|\/reports$|\/inventory$/.test(path)) return 'dashboard';
  if (/\/view$|\/profile$|\/ledger$|\/review\/|\/orders\/[^/]+$|\/installations\/[^/]+$/.test(path)) return 'detail';
  return 'table';
}
function Bone({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`pc-skeleton-block rounded-md ${className}`} />;
}
export function PageSkeleton({ variant, paused = false, embedded = false }: { variant?: Variant; paused?: boolean; embedded?: boolean }) {
  const location = useLocation();
  const mode = variant ?? chooseVariant(location.pathname);
  return <section className={`pc-page-skeleton w-full space-y-4 rounded-xl border border-slate-200 bg-white p-3 sm:p-4 ${embedded ? "pc-skeleton-embedded" : ""}`} role="status" aria-label={paused ? "Page awaiting retry" : "Loading page"} aria-busy={!paused} data-paused={paused}>
    <span className="sr-only">{paused ? 'Page awaiting retry' : 'Loading page content…'}</span>
    <div className="flex items-center justify-between gap-4"><div className="space-y-2"><Bone className="h-5 w-44" /><Bone className="h-3 w-28" /></div><Bone className="h-8 w-24" /></div>
    {mode !== 'detail' && mode !== 'form' && mode !== 'modal' && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <div key={i} className="rounded-lg border border-slate-100 p-3"><Bone className="mb-3 h-3 w-20" /><Bone className="h-7 w-16" /></div>)}</div>}
    {mode === 'modal' ? <div className="space-y-3"><Bone className="h-5 w-2/3" /><Bone className="h-3 w-full" /><Bone className="h-3 w-5/6" /><div className="grid grid-cols-2 gap-3">{Array.from({ length: 4 }, (_, i) => <Bone key={i} className="h-10 w-full" />)}</div><div className="flex justify-end gap-2"><Bone className="h-9 w-20" /><Bone className="h-9 w-28" /></div></div> : mode === 'form' ? <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 8 }, (_, i) => <div key={i} className="space-y-2"><Bone className="h-3 w-24" /><Bone className="h-10 w-full" /></div>)}</div>
    : mode === 'detail' ? <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 6 }, (_, i) => <div key={i} className="space-y-2 rounded-lg border border-slate-100 p-3"><Bone className="h-3 w-24" /><Bone className="h-5 w-3/4" /></div>)}</div>
    : <div className="space-y-2"><div className="flex gap-3"><Bone className="h-9 flex-1" /><Bone className="h-9 w-28" /></div><div className="overflow-hidden rounded-lg border border-slate-100"><Bone className="h-10 w-full rounded-none" />{Array.from({ length: mode === 'dashboard' ? 5 : 8 }, (_, i) => <div key={i} className="flex gap-4 border-t border-slate-100 p-3"><Bone className="h-4 w-1/5" /><Bone className="h-4 flex-1" /><Bone className="h-4 w-1/6" /><Bone className="h-4 w-16" /></div>)}</div></div>}
  </section>;
}
