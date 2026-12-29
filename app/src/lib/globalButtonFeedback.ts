/**
 * Instant visual acknowledgement for native buttons across the portal.
 * Visual only: never intercepts clicks, changes disabled state, or assumes
 * a network request completed. Existing mutation-specific busy states own that.
 */
export function installGlobalButtonFeedback(): void {
  if (typeof document === 'undefined') return;
  const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

  // An immediate, temporary visual acknowledgement for actionable commands.
  // The original React-rendered label and handler remain untouched; this is
  // intentionally NOT a substitute for a mutation's authoritative busy state.
  const actionLabels: Record<string, string> = {
    process: 'Processing…', approve: 'Approving…', accept: 'Accepting…',
    reject: 'Rejecting…', save: 'Saving…', submit: 'Submitting…',
    confirm: 'Confirming…', update: 'Updating…', upload: 'Uploading…',
    download: 'Preparing…', export: 'Exporting…', delete: 'Deleting…',
    remove: 'Removing…', dispatch: 'Dispatching…', issue: 'Issuing…',
    receive: 'Receiving…', retry: 'Retrying…', send: 'Sending…',
    apply: 'Applying…', create: 'Creating…', add: 'Adding…',
    cancel: 'Returning…', back: 'Returning…', return: 'Returning…',
    close: 'Closing…', print: 'Preparing…',
  };
  const feedbackTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
  const clearActionFeedback = (element: HTMLElement) => {
    const timer = feedbackTimers.get(element);
    if (timer !== undefined) clearTimeout(timer);
    feedbackTimers.delete(element);
    element.removeAttribute('data-pc-action-feedback');
    element.classList.remove('pc-button-action-feedback');
  };
  const acknowledgeAction = (button: HTMLElement) => {
    // Never replace an existing React-controlled busy label or busy indicator.
    if (button.matches('[aria-busy="true"], [data-loading="true"]')) return;
    const label = (button.getAttribute('aria-label') || button.textContent || '').trim().replace(/\\s+/g, ' ');
    if (!label || /(?:ing…|ing\\.\\.\\.|loading|please wait|queued|working)/i.test(label)) return;
    const word = label.toLowerCase().match(/^[a-z]+/)?.[0] ?? '';
    const next = actionLabels[word];
    if (!next) return; // Tabs, search, sorting, filters, and toggles keep their labels.
    clearActionFeedback(button);
    button.setAttribute('data-pc-action-feedback', next);
    button.classList.add('pc-button-action-feedback');
    feedbackTimers.set(button, setTimeout(() => clearActionFeedback(button), 1100));
  };

  const getButton = (target: EventTarget | null): HTMLElement | null => {
    if (!(target instanceof Element)) return null;
    return target.closest<HTMLElement>('button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"]');
  };
  const eligible = (element: HTMLElement | null): element is HTMLElement =>
    Boolean(element && !element.matches(':disabled, [aria-disabled="true"]'));
  const clearTimer = (element: HTMLElement) => {
    const timer = timers.get(element);
    if (timer !== undefined) clearTimeout(timer);
  };
  document.addEventListener('pointerdown', (event) => {
    const button = getButton(event.target);
    if (!eligible(button)) return;
    button.classList.add('pc-button-pressing');
  }, { capture: true, passive: true });
  const release = (event: Event) => {
    const button = getButton(event.target);
    if (button) button.classList.remove('pc-button-pressing');
  };
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  document.addEventListener('click', (event) => {
    const button = getButton(event.target);
    if (!eligible(button)) return;
    clearTimer(button);
    button.classList.remove('pc-button-pressing');
    button.classList.add('pc-button-acknowledged');
    acknowledgeAction(button);
    timers.set(button, setTimeout(() => {
      button.classList.remove('pc-button-acknowledged');
      timers.delete(button);
    }, 480));
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const button = getButton(event.target);
    if (eligible(button)) button.classList.add('pc-button-pressing');
  }, true);
  document.addEventListener('keyup', release, true);
}
