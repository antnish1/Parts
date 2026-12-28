const IMAGE = '/Glossy%20Clipboard%20with%20Megaphone%20and%20Checkmark.png';
const EMPTY_TEXT = /^(?:no .{0,100}(?:found|available|match|yet|to display)|nothing to (?:show|display)|no records|no data|no results|no entries|no orders|no dispatches|no installations)/i;
const IGNORE = /loading|fetching|error|failed|unable|could not/i;
function enhance() {
  document.querySelectorAll<HTMLTableElement>('table').forEach(table => {
    if (!table.isConnected || !table.tHead) return;
    const body = table.tBodies[0];
    if (!body) return;
    const rows = Array.from(body.rows);
    const hasData = rows.some(row => row.cells.length > 1 && !row.querySelector('[colspan]'));
    const shell = table.parentElement as HTMLElement | null;
    if (!shell) return;
    const existing = shell.querySelector<HTMLElement>(':scope > .pc-global-empty-state');
    if (hasData) { existing?.remove(); return; }
    const textCandidates = [...Array.from(body.querySelectorAll<HTMLElement>('td[colspan],td')), ...Array.from(shell.querySelectorAll<HTMLElement>(':scope > div,:scope > p'))];
    const source = textCandidates.find(el => {
      const text = (el.textContent || '').trim();
      return text.length < 130 && EMPTY_TEXT.test(text) && !IGNORE.test(text);
    });
    if (!source) { existing?.remove(); return; }
    if (shell.querySelector('.installation-records-empty img, .pc-global-empty-state img')) return;
    if (shell.querySelector('img[src*="Glossy%20Clipboard"],img[src*="Glossy Clipboard"]')) return;
    const message = (source.textContent || '').trim();
    if (existing?.dataset.message === message) return;
    existing?.remove();
    shell.classList.add('pc-empty-table-shell');
    source.classList.add('pc-empty-original-message');
    const state = document.createElement('div');
    state.className = 'pc-global-empty-state';
    state.dataset.message = message;
    state.setAttribute('role','status');
    const img = document.createElement('img');
    img.src = IMAGE; img.alt = ''; img.loading = 'lazy';
    const label = document.createElement('p'); label.textContent = message;
    state.append(img,label);
    shell.append(state);
  });
}
export function installGlobalEmptyTables() {
  if (typeof document === 'undefined') return;
  let pending = false;
  const schedule = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => { pending = false; enhance(); });
  };
  schedule();
  new MutationObserver(schedule).observe(document.getElementById('root') || document.body,{childList:true,subtree:true,characterData:true});
}
