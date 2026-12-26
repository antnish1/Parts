import { useEffect } from 'react';

/**
 * Animate search hints inside existing inputs without replacing the inputs,
 * their handlers, dimensions, icons or existing autocomplete behavior.
 */
export function useSlidingSearchPlaceholders() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const entries = new Map<HTMLInputElement, { hint: HTMLSpanElement; original: string; terms: string[]; index: number }>();
    const searchWords = /^(search|find|filter|lookup)\b/i;

    function termsFor(placeholder: string) {
      // Never imply a search capability the underlying field does not support.
      // Only rotate through fields explicitly advertised by the existing search hint.
      const parts = placeholder.split(/\s*(?:,|\/|\bor\b)\s*/i).map(part => part.trim()).filter(Boolean);
      if (parts.length < 2) return [placeholder.trim()];
      const prefix = /^(search|find|filter|lookup)\b/i.exec(parts[0])?.[0] ?? 'Search';
      return [parts[0], ...parts.slice(1).map(part => prefix + ' ' + part.replace(/^by\s+/i, 'by '))];
    }

    function eligible(input: HTMLInputElement) {
      const placeholder = input.getAttribute('placeholder') ?? '';
      const type = input.type.toLowerCase();
      if (input.disabled || input.readOnly || !placeholder || !['text', 'search'].includes(type)) return false;
      if (input.closest('[data-no-sliding-placeholder]')) return false;
      return type === 'search' || searchWords.test(placeholder) || /search|filter/i.test(input.getAttribute('aria-label') ?? '');
    }

    function position(input: HTMLInputElement, hint: HTMLSpanElement) {
      const rect = input.getBoundingClientRect();
      const style = window.getComputedStyle(input);
      // Customer Ledger: anchor the rotating hint to the search input itself,
      // not the viewport, so scrolling cannot detach it from the field.
      const ledgerRoot = input.closest('.customer-ledger-search .pc-search-autocomplete');
      const anchorRect = ledgerRoot?.getBoundingClientRect();
      const leftPad = Number.parseFloat(style.paddingLeft) || 10;
      const rightPad = Number.parseFloat(style.paddingRight) || 10;
      hint.style.left = (anchorRect ? rect.left - anchorRect.left + leftPad : rect.left + leftPad) + 'px';
      hint.style.top = (anchorRect ? rect.top - anchorRect.top : rect.top) + 'px';
      hint.style.width = Math.max(0, rect.width - leftPad - rightPad) + 'px';
      hint.style.height = rect.height + 'px';
      hint.style.font = style.font;
      hint.style.letterSpacing = style.letterSpacing;
      hint.style.textAlign = style.textAlign;
      hint.style.visibility = rect.width && rect.height && rect.bottom > 0 && rect.top < innerHeight ? 'visible' : 'hidden';
    }

    function sync() {
      document.querySelectorAll<HTMLInputElement>('input[placeholder]').forEach(input => {
        if (entries.has(input) || !eligible(input)) return;
        const original = input.getAttribute('placeholder') ?? '';
        const hint = document.createElement('span');
        hint.className = 'pc-sliding-placeholder';
        hint.setAttribute('aria-hidden', 'true');
        hint.textContent = original;
        const ledgerRoot = input.closest('.customer-ledger-search .pc-search-autocomplete');
        if (ledgerRoot) {
          hint.classList.add('pc-sliding-placeholder-ledger');
          ledgerRoot.appendChild(hint);
        } else {
          document.body.appendChild(hint);
        }
        entries.set(input, { hint, original, terms: [...new Set(termsFor(original))], index: 0 });
        input.classList.add('pc-has-sliding-placeholder');
        position(input, hint);
      });
      for (const [input, entry] of entries) {
        if (!input.isConnected) {
          entry.hint.remove();
          entries.delete(input);
          continue;
        }
        const show = !input.value && document.activeElement !== input && !input.disabled;
        entry.hint.style.display = show ? 'flex' : 'none';
        position(input, entry.hint);
      }
    }

    let scheduled = false;
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => { scheduled = false; sync(); });
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.getElementById('root') ?? document.body, { childList: true, subtree: true });
    const advance = window.setInterval(() => {
      for (const [input, entry] of entries) {
        if (input.value || document.activeElement === input || input.disabled) continue;
        entry.index = (entry.index + 1) % entry.terms.length;
        entry.hint.textContent = entry.terms[entry.index];
        if (!reduceMotion.matches) {
          entry.hint.classList.remove('pc-sliding-placeholder-enter');
          void entry.hint.offsetWidth;
          entry.hint.classList.add('pc-sliding-placeholder-enter');
        }
      }
      schedule();
    }, 2600);
    document.addEventListener('input', schedule, true);
    document.addEventListener('focusin', schedule, true);
    document.addEventListener('focusout', schedule, true);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    sync();
    return () => {
      observer.disconnect();
      clearInterval(advance);
      document.removeEventListener('input', schedule, true);
      document.removeEventListener('focusin', schedule, true);
      document.removeEventListener('focusout', schedule, true);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      for (const [input, entry] of entries) {
        if (input.isConnected) input.classList.remove('pc-has-sliding-placeholder');
        entry.hint.remove();
      }
      entries.clear();
    };
  }, []);
}
