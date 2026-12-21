type Props = { page: number; onPageChange: (page: number) => void; total: number; pageSize?: number };
export function TablePagination({ page, onPageChange, total, pageSize = 15 }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(page, 1), pages);
  const start = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const end = Math.min(current * pageSize, total);
  return <nav aria-label="Table pagination" data-page-pagination="true" className="pc-integrated-pagination flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px]">
    <span aria-live="polite">Showing {start}–{end} of {total}</span>
    <div className="flex items-center gap-1.5">
      <button type="button" className="min-h-7 rounded-md border border-slate-300 px-2 py-1 leading-none disabled:cursor-not-allowed disabled:opacity-40" disabled={current <= 1} onClick={() => onPageChange(current - 1)}>Previous</button>
      <span className="min-w-9 text-center tabular-nums">{current} / {pages}</span>
      <button type="button" className="min-h-7 rounded-md border border-slate-300 px-2 py-1 leading-none disabled:cursor-not-allowed disabled:opacity-40" disabled={current >= pages} onClick={() => onPageChange(current + 1)}>Next</button>
    </div>
  </nav>;
}
