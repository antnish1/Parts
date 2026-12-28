/**
 * Instant visual acknowledgement for native buttons across the portal.
 * Visual only: never intercepts clicks, changes disabled state, or assumes
 * a network request completed. Existing mutation-specific busy states own that.
 */
export function installGlobalButtonFeedback(): void {
  if (typeof document === 'undefined') return;
  const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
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
