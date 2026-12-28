export function installCompactPagination() {
  if (typeof document === 'undefined') return;
  const selector = '[data-page-pagination],.pc-integrated-pagination,[class*="pagination"],[class*="Pagination"],[class*="pager"],[class*="Pager"],[class*="page-nav"],[class*="pageNav"]';
  const enhance = () => {
    document.querySelectorAll<HTMLElement>(selector).forEach(container => {
      container.querySelectorAll<HTMLButtonElement>('button').forEach(button => {
        if (button.dataset.paginationArrow) return;
        const label = (button.textContent || '').trim().toLowerCase();
        const aria = (button.getAttribute('aria-label') || '').trim().toLowerCase();
        const prev = /^(previous|prev|previous page|‹|«|←)$/.test(label) || /^(previous|prev|previous page)$/.test(aria);
        const next = /^(next|next page|›|»|→)$/.test(label) || /^(next|next page)$/.test(aria);
        if (!prev && !next) return;
        button.dataset.paginationArrow = prev ? 'previous' : 'next';
        button.setAttribute('aria-label', prev ? 'Previous page' : 'Next page');
      });
    });
  };
  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; enhance(); });
  };
  queue();
  new MutationObserver(queue).observe(document.getElementById('root') || document.body, { childList: true, subtree: true });
}
