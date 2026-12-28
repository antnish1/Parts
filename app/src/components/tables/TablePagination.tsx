type Props = { page: number; onPageChange: (page: number) => void; total: number; pageSize?: number };
export function TablePagination({ page, onPageChange, total, pageSize = 15 }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(page, 1), pages);
  const start = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const end = Math.min(current * pageSize, total);
  return <nav aria-label="Table pagination" data-page-pagination="true" className="pc-integrated-pagination flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px]">
    <span aria-live="polite">Showing {start}–{end} of {total}</span>
    <div className="flex items-center gap-1.5">
      <button type="button" data-pagination-arrow="previous" aria-label="Previous page" className="pc-compact-page-arrow" disabled={current <= 1} onClick={() => onPageChange(current - 1)}><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
      <span className="pc-compact-page-count tabular-nums">{current} / {pages}</span>
      <button type="button" data-pagination-arrow="next" aria-label="Next page" className="pc-compact-page-arrow" disabled={current >= pages} onClick={() => onPageChange(current + 1)}><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button>
    </div>
  </nav>;
}
