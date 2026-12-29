import { PageSkeleton } from './PageSkeleton';

/** Reusable loading placeholders for async dialogs, KPI panels and table regions.
 * Render only while the corresponding data is initially loading.
 * Do not replace existing content during background refetches. */
export function ModalSkeleton() {
  return <div className="pc-skeleton-modal" role="status" aria-label="Loading dialog"><PageSkeleton variant="modal" embedded /></div>;
}
export function TableSkeleton() {
  return <PageSkeleton variant="table" embedded />;
}
export function FormSkeleton() {
  return <PageSkeleton variant="form" embedded />;
}
export function DetailSkeleton() {
  return <PageSkeleton variant="detail" embedded />;
}
export function DashboardSkeleton() {
  return <PageSkeleton variant="dashboard" embedded />;
}
export function KpiSkeleton() {
  return <div className="pc-skeleton-kpi-row" role="status" aria-label="Loading summary">{Array.from({length:4},(_,i)=><div key={i} className="pc-skeleton-block rounded-lg" />)}</div>;
}
