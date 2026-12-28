/** Normalize legacy pagers without replacing their React click handlers. */
export function installCompactPagination() {
  if (typeof document === 'undefined') return;
  const selector = '[data-page-pagination],.pc-integrated-pagination,nav[aria-label="Table pagination"],[class*="pagination"],[class*="Pagination"],[class*="pager"],[class*="Pager"]';
  const arrow = (direction: 'previous' | 'next') => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '14'); svg.setAttribute('height', '14');
    svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', direction === 'previous' ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6');
    svg.appendChild(path); return svg;
  };
  const enhance = () => {
    document.querySelectorAll<HTMLElement>(selector).forEach(container => {
      const buttons = [...container.querySelectorAll<HTMLButtonElement>('button')];
      let found = false;
      buttons.forEach(button => {
        const label = (button.textContent || '').trim().toLowerCase();
        const aria = (button.getAttribute('aria-label') || '').trim().toLowerCase();
        const prev = /^(previous|prev|previous page|‹|«|←)$/.test(label) || /^(previous|prev|previous page)$/.test(aria);
        const next = /^(next|next page|›|»|→)$/.test(label) || /^(next|next page)$/.test(aria);
        const direction = prev ? 'previous' : next ? 'next' : null;
        if (!direction && !button.dataset.paginationArrow) return;
        found = true;
        if (!direction || button.dataset.pcArrowEnhanced === direction) return;
        button.dataset.paginationArrow = direction;
        button.dataset.pcArrowEnhanced = direction;
        button.setAttribute('aria-label', direction === 'previous' ? 'Previous page' : 'Next page');
        button.replaceChildren(arrow(direction));
      });
      if (!found && !container.querySelector('[data-pagination-arrow]')) return;
      container.classList.add('pc-unified-pager');
      // Change only leaf labels, not parent containers or live React-managed page values.
      container.querySelectorAll<HTMLElement>('span,small').forEach(el => {
        if (el.children.length) return;
        const value = (el.textContent || '').trim();
        const page = value.match(/^Page\\s+(\\d+)\\s+of\\s+(\\d+)$/i);
        if (page) { const normalized = `${page[1]} / ${page[2]}`; if (value !== normalized) el.textContent = normalized; return; }
        const showing = value.match(/^Showing\\s+(?:\\d+\\s*[–-]\\s*)?(\\d+)\\s+of\\s+(\\d+)(?:\\s+\\w+)?$/i);
        if (showing) { const normalized = `Showing ${showing[1]} of ${showing[2]}`; if (value !== normalized) el.textContent = normalized; }
      });
    });
  };
  let queued = false;
  const queue = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; enhance(); }); };
  queue();
  new MutationObserver(queue).observe(document.getElementById('root') || document.body, { childList: true, subtree: true });
}
