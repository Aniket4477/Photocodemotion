export class ToastManager {
  private readonly container: HTMLElement;
  private hideTimer: number | null = null;

  constructor(parent: HTMLElement = document.body) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    parent.appendChild(el);
    this.container = el;
  }

  show(message: string, kind: 'info' | 'error' = 'info', durationMs = 4200): void {
    this.container.textContent = message;
    this.container.dataset.kind = kind;
    this.container.classList.add('visible');

    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
    }
    this.hideTimer = window.setTimeout(() => {
      this.container.classList.remove('visible');
      this.hideTimer = null;
    }, durationMs);
  }
}
