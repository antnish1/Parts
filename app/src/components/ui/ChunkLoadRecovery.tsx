import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { PageSkeleton } from './PageSkeleton';

function isChunkError(value: unknown) {
  const message = value instanceof Error ? [value.message, String((value as Error & { cause?: unknown }).cause ?? '')].join(' ') : String(value ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [^ ]+ failed|Failed to load module script|error loading dynamically imported module|Unable to preload CSS/i.test(message);
}

type State = { error: Error | null };
export class ChunkLoadRecovery extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Parts Connect route failure', { kind: isChunkError(error) ? 'asset-loading' : 'runtime', path: location.pathname, error, componentStack: info.componentStack });
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = isChunkError(error);
    return (
      <div role="alert" className="mx-auto mt-8 max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center text-slate-800">
        <p className="font-semibold">{chunk ? 'This page could not load its application files.' : 'This page encountered an unexpected error.'}</p>
        <p className="mt-2 text-sm text-slate-500">{chunk ? 'Check your connection or reload to get the latest version.' : 'Try opening another page or reload to try again.'} Reloading may discard unsaved changes.</p>
        <button type="button" className="mt-4 rounded-lg bg-blue-900 px-4 py-2 text-sm font-bold text-white" onClick={() => { if (window.confirm('Reload the portal? Unsaved changes may be lost.')) location.reload(); }}>Reload page</button>
        {!chunk && <button type="button" className="ml-2 mt-4 rounded-lg border px-4 py-2 text-sm" onClick={() => this.setState({ error: null })}>Try again</button>}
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
