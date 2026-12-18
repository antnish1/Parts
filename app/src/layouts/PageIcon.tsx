import { useState } from 'react';
import type { LucideIcon } from 'lucide-react';

const artwork: Record<string, string> = {
  '/': 'dashboard', '/orders/new': 'new-order', '/orders/track': 'orders-track',
  '/parts/diary': 'parts-diary', '/orders/delayed-vor': 'delayed-vor',
  '/orders/pending-issue': 'pending', '/approvals/pending': 'approvals',
  '/admin/approved': 'queue', '/credit-dispatch': 'credit-dispatch',
  '/ta-da': 'ta-da', '/installations': 'engine-breaker',
  '/docket-scanner': 'docket-scanner', '/parts/location-finder': 'search',
  '/manager/dashboard': 'manager', '/inventory': 'inventory', '/uploads': 'uploads',
  '/inventory/upload': 'master', '/reports': 'reports', '/developer/workspace': 'developer',
  'payment': 'payments', 'user-management': 'user-access',
};

export function PageIcon({ route, fallback: Fallback, label, className = 'h-7 w-7' }: {
  route: string; fallback: LucideIcon; label?: string; className?: string;
}) {
  const key = artwork[route === '/' && label === 'Approved Orders' ? '/admin/approved' : route];
  const [failed, setFailed] = useState<string>();
  if (!key || failed === key) return <Fallback aria-hidden="true" className={className} />;
  return <img src={`${import.meta.env.BASE_URL}icons/3d/${key}.png`} alt="" aria-hidden="true"
    className={`shrink-0 bg-transparent object-contain ${className}`} onError={() => setFailed(key)} />;
}
