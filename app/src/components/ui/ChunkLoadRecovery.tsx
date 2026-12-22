import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { PageSkeleton } from './PageSkeleton';

function isChunkError(value: unknown) {
  const message = value instanceof Error ? [value.message, String((value as Error & { cause?: unknown }).cause ?? '')].join(' ') : String(value ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [^ ]+ failed|Failed to load module script|error loading dynamically imported module|Unable to preload CSS/i.test(message);
}

type State = { error: Error | null; attempts: number; recovering: boolean };
const recoveryKey = 'pc-route-recovery';
const safeReadOnlyRoute = /^(\/credit-dispatch|\/approvals\/[^/]+|\/orders\/(track|delayed-vor|pending-issue)|\/inventory|\/reports|\/ta-da|\/developer\/workspace)$/;

export class ChunkLoadRecovery extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, attempts: 0, recovering: false };
  private timer?: number;
  static getDerivedStateFromError(error: Error): Partial<State> { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    const chunk = isChunkError(error);
    console.error('Parts Connect route failure', { kind: chunk ? 'asset-loading' : 'runtime', path: location.pathname, error, componentStack: info.componentStack });
    // A stale deployment chunk cannot be retried without a document reload.
    // Do that at most once, only for read-only routes, and never show a confirm dialog.
    if (chunk && safeReadOnlyRoute.test(location.pathname) && !location.pathname.includes('/review/')) {
      if (navigator.onLine) {
        try {
          const last = Number(sessionStorage.getItem(recoveryKey) || 0);
          if (Date.now() - last > 120000) {
            sessionStorage.setItem(recoveryKey, String(Date.now()));
            this.setState({ recovering: true });
            this.timer = window.setTimeout(() => location.reload(), 900);
            return;
          }
        } catch { /* session storage may be blocked */ }
      }
    }
    // Runtime errors need a visible fallback after bounded retries; never silently mask a persistent crash.\n    // Silently retry transient route failures; bounded to avoid infinite reload loops.
    if (!chunk && this.state.attempts < 3) {
      const next = this.state.attempts + 1;
      this.setState({ recovering: true, attempts: next });
      this.timer = window.setTimeout(() => {
        this.setState({ error: null, recovering: false });
      }, 600 * next);
    }
  }
  componentWillUnmount() { window.clearTimeout(this.timer); }
  render() {
    if (!this.state.error) return this.props.children;
    if (this.state.recovering) return <PageSkeleton />;
    // Terminal failures must not leave users staring at a permanent skeleton.
    return <main role="alert" className="mx-auto mt-6 max-w-lg rounded-xl border border-slate-600 bg-slate-900 p-6 text-center text-white">
      <h2 className="text-base font-bold">This page could not finish loading</h2>
      <p className="mt-2 text-sm text-slate-300">Please retry. Your unsaved form entries may be lost if you reload.</p>
      <button type="button" className="mt-4 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-500" onClick={() => this.setState({ error: null, attempts: 0, recovering: false })}>Retry page</button>
    </main>;
  }
}

export function RouteLoadRecovery({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  return <ChunkLoadRecovery key={pathname + search}><Suspense fallback={<PageSkeleton />}>{children}</Suspense></ChunkLoadRecovery>;
}

export function installChunkLoadRecovery() {
  window.addEventListener('vite:preloadError', (event) => {
    console.error('Parts Connect asset preload failed', (event as Event & { payload?: unknown }).payload);
  });
}
