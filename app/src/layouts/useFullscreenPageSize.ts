import { useSyncExternalStore } from 'react';
function subscribe(callback: () => void) {
  document.addEventListener('fullscreenchange', callback);
  return () => document.removeEventListener('fullscreenchange', callback);
}
const snapshot = () => Boolean(document.fullscreenElement);
export function useFullscreenPageSize(normal: number): number {
  const fullscreen = useSyncExternalStore(subscribe, snapshot, () => false);
  return normal + (fullscreen ? 5 : 0);
}
