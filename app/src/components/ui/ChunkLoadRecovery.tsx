import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { PageSkeleton } from './PageSkeleton';

function isChunkError(value: unknown) {
  const message = value instanceof Error ? [value.message, String((value as Error & { cause?: unknown }).cause ?? '')].join(' ') : String(value ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [^ ]+ failed|Failed to load module script|error loading dynamically imported module|Unable to preload CSS/i.test(message);
}

type State = { error: Error | null; attempts: number; recovering: boolean };
const recoveryKey = 'pc-route-recovery';
const recoveryWindowMs = 120000;
function recoveryStorageKey(pathname: string) {
  // A failure on one route must not suppress recovery on another route.
  return `${recoveryKey}:${pathname}`;
}
const errorReportKey = 'pc-last-route-error';
// Request a fresh HTML entrypoint when a hashed module from an old deployment disappears.
// A query parameter changes the navigation URL without changing the React route.
function reloadFreshEntrypoint() {
  const url = new URL(window.location.href);
  url.searchParams.set('_pc_asset_refresh', String(Date.now()));
  window.location.replace(url.toString());
}

// Route chunks are shared across the portal; do not treat this as an order-only issue.
// Only automatically reload read-only views. Entry/edit forms keep their data and
// present the explicit reload action instead.
const unsafeAutoReloadRoute = new RegExp('(?:/(?:new|edit|correct|create|manage|review)(?:/|$)|/inventory/upload$|/developer/workspace$)');
function canAutoReloadRoute(pathname: string) {
  // The new-order route cannot mount its form when its lazy module fails to load.\n  // One guarded refresh is safe here and fetches the current deployment manifest.\n  if (pathname === '/orders/new') return true;\n  return !unsafeAutoReloadRoute.test(pathname);
}

export class ChunkLoadRecovery extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, attempts: 0, recovering: false };
  private timer?: number;
  static getDerivedStateFromError(error: Error): Partial<State> { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    const chunk = isChunkError(error);
    console.error('Parts Connect route failure', { kind: chunk ? 'asset-loading' : 'runtime', path: location.pathname, error, componentStack: info.componentStack });
    try { sessionStorage.setItem(errorReportKey, JSON.stringify({ path: location.pathname, kind: chunk ? 'asset-loading' : 'runtime', message: error.message, stack: error.stack?.slice(0, 2000), at: new Date().toISOString() })); } catch { /* storage may be unavailable */ }
    // A stale deployment chunk cannot be retried without a document reload.
    // Do that at most once, only for read-only routes, and never show a confirm dialog.
    if (chunk && canAutoReloadRoute(location.pathname) && !location.pathname.includes('/review/')) {
      if (navigator.onLine) {
        try {
          const key = recoveryStorageKey(location.pathname);
          const last = Number(sessionStorage.getItem(key) || 0);
          if (Date.now() - last > recoveryWindowMs) {
            sessionStorage.setItem(key, String(Date.now()));
            this.setState({ recovering: true });
            this.timer = window.setTimeout(reloadFreshEntrypoint, 900);
            return;
          }
        } catch { /* session storage may be blocked */ }
      }
    }
    // Retry a transient render failure only once. Repeated retries delay the error
    // message and cannot repair a deterministic component exception.
    if (!chunk && this.state.attempts < 1) {
      const next = this.state.attempts + 1;
      this.setState({ recovering: true, attempts: next });
      this.timer = window.setTimeout(() => {
        this.setState({ error: null, recovering: false });
      }, 250);
    }
  }
  componentWillUnmount() { window.clearTimeout(this.timer); }
  render() {
    if (!this.state.error) return this.props.children;
    if (this.state.recovering) return <PageSkeleton />;
    // Keep the surrounding portal functional after a persistent route failure.
    // Avoid automatic full-page reloads for runtime exceptions, which can erase form input.
    return <section role="alert" className="mx-auto my-6 max-w-2xl rounded-xl border border-amber-500/40 bg-[#171717] p-5 text-[#f3ede0]">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="mt-0.5 text-xl text-amber-400">!</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold text-amber-300">{isChunkError(this.state.error) ? 'This page needs the latest website files' : 'This section is temporarily unavailable'}</h2>
          <p className="mt-1 text-xs text-slate-300">{isChunkError(this.state.error) ? 'A page file could not be loaded, often after a website update. Reload to fetch the current version. Save any unsent form details first.' : 'The rest of Parts Connect is still available. You can reopen this section without refreshing the entire website.'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="rounded-md bg-amber-400 px-3 py-2 text-xs font-semibold text-black hover:bg-amber-300" onClick={() => this.setState({ error: null, attempts: 0, recovering: false })} disabled={isChunkError(this.state.error)}>Reopen section</button>
            {isChunkError(this.state.error) ? <button type="button" className="rounded-md border border-amber-500/50 px-3 py-2 text-xs font-semibold text-amber-200" onClick={reloadFreshEntrypoint}>Reload latest website</button> : null}
            <button type="button" className="rounded-md border border-amber-500/50 px-3 py-2 text-xs font-semibold text-amber-200" onClick={() => { try { navigator.clipboard?.writeText(sessionStorage.getItem(errorReportKey) || this.state.error?.message || 'Unknown route error'); } catch { /* clipboard may be unavailable */ } }}>Copy error details</button>
          </div>
        </div>
      </div>
    </section>;
  }
}

export function RouteLoadRecovery({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  return <ChunkLoadRecovery key={pathname + search}><Suspense fallback={<PageSkeleton />}>{children}</Suspense></ChunkLoadRecovery>;
}

export function installChunkLoadRecovery() {
  window.addEventListener('vite:preloadError', (event) => {
    console.error('Parts Connect asset preload failed', (event as Event & { payload?: unknown }).payload);
    // Let the route error boundary handle recovery; do not reload here too,
    // because a second independent reload handler could create a loop.
  });
}
