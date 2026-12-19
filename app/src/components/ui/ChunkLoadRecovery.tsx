import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { PageSkeleton } from './PageSkeleton';

function isChunkError(value: unknown) {
  const message = value instanceof Error ? [value.message, String((value as Error & { cause?: unknown }).cause ?? '')].join(' ') : String(value ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [^ ]+ failed|Failed to load module script|error loading dynamically imported module|Unable to preload CSS/i.test(message);
}

type State = { error: Error | null; recovering?: boolean };
const recoveryKey = 'pc-route-recovery';
export class ChunkLoadRecovery extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Parts Connect route failure', { kind: isChunkError(error) ? 'asset-loading' : 'runtime', path: location.pathname, error, componentStack: info.componentStack });
    // Reload only on read-only list routes; preserve potentially unsaved forms.
    if (isChunkError(error) && /^(\/credit-dispatch|\/approvals\/[^/]+|\/orders\/(track|delayed-vor|pending-issue)|\/inventory|\/reports)$/.test(location.pathname) && !location.pathname.includes('/review/')) this.recover();
  }
  private timer?: number;
  componentWillUnmount() { window.clearTimeout(this.timer); }
  private recover = () => {
    if (!navigator.onLine) return;
    try {
      const last = Number(sessionStorage.getItem(recoveryKey) || 0);
      if (Date.now() - last < 120000) return;
      sessionStorage.setItem(recoveryKey, String(Date.now()));
    } catch { return; }
    this.setState({ recovering: true });
    this.timer = window.setTimeout(() => location.reload(), 900);
  };
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = isChunkError(error);
    return (
      <div className="pc-route-recovery">
        <div role="alert" className="pc-route-recovery-notice">
          <span>{this.state.recovering ? 'Reconnecting…' : 'Connection interrupted. Please try again.'}</span>
          {!this.state.recovering && <button type="button" onClick={() => {
            if (chunk) {
              if (window.confirm('Refresh the portal? Unsaved changes may be lost.')) location.reload();
            } else this.setState({ error: null });
          }}>Retry</button>}
        </div>
        <PageSkeleton paused={!this.state.recovering} />
      </div>
    );
  }
}

export function RouteLoadRecovery({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  return <ChunkLoadRecovery key={pathname + search}><Suspense fallback={<PageSkeleton />}>{children}</Suspense></ChunkLoadRecovery>;
}

export function installChunkLoadRecovery() {
  // Let Vite propagate the failure to React rather than suppressing the rejection.
  // Never automatically reload: another form or pending operation may be unsaved.
  window.addEventListener('vite:preloadError', (event) => {
    console.error('Parts Connect asset preload failed', (event as Event & { payload?: unknown }).payload);
  });
}
