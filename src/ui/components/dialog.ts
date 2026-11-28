import { t } from '../../i18n';
import { html, query, type SafeHtml, setElementHTML } from '../html';
import { promptHtml } from './prompt';

export interface DialogOptions {
  title: string;
  message: SafeHtml | string;
  icon?: SafeHtml;
  // Without a cancel label the dialog is a message with a single button
  confirmLabel?: string;
  cancelLabel?: string;
  // Red confirm button, for unfollowing
  danger?: boolean;
}

// Close function of the dialog open in each view, so a new one replaces it
const openDialogs = new WeakMap<HTMLElement, (confirmed: boolean) => void>();

// Close whichever dialog is currently open in `root`, if any
export function closeActiveDialog(root: HTMLElement): boolean {
  const close = openDialogs.get(root);
  if (!close) return false;
  close(false);
  return true;
}

// Show a dialog over the view rendered in `root` (the overlay body) without blocking the page.
// Resolves true when confirmed, false when cancelled or replaced by another dialog. It goes away
// with the view, since rendering the next view replaces everything in `root`.
export function showDialog(root: HTMLElement, options: DialogOptions): Promise<boolean> {
  openDialogs.get(root)?.(false);

  const dialog = document.createElement('div');
  dialog.className = 'iu-dialog';
  dialog.setAttribute('role', options.cancelLabel ? 'alertdialog' : 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', options.title);
  setElementHTML(
    dialog,
    html`
      <div class="iu-dialog-panel iu-dialog-content">
        ${promptHtml({
          icon: options.icon,
          title: options.title,
          text: typeof options.message === 'string' ? html`${options.message}` : options.message,
          actions: html`
            ${options.cancelLabel && html`<button class="iu-btn-export" data-dialog-cancel>${options.cancelLabel}</button>`}
            <button class="iu-btn-export ${options.danger ? 'iu-btn-danger' : 'iu-btn-primary'}" data-dialog-confirm>
              ${options.confirmLabel ?? t('app.ok')}
            </button>
          `,
        })}
      </div>
    `
  );
  root.appendChild(dialog);

  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  return new Promise((resolve) => {
    const close = (confirmed: boolean) => {
      openDialogs.delete(root);
      dialog.remove();
      if (previousFocus?.isConnected) previousFocus.focus();
      resolve(confirmed);
    };
    openDialogs.set(root, close);

    const confirmBtn = query<HTMLButtonElement>(dialog, '[data-dialog-confirm]');
    const cancelBtn = dialog.querySelector<HTMLButtonElement>('[data-dialog-cancel]');
    const buttons = cancelBtn ? [cancelBtn, confirmBtn] : [confirmBtn];

    confirmBtn.addEventListener('click', () => close(true));
    cancelBtn?.addEventListener('click', () => close(false));
    if (cancelBtn) {
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog) close(false);
      });
    }
    dialog.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(false);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = (index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
        buttons[next].focus();
      }
    });
    // Enter confirms, as it did with the browser's dialogs
    confirmBtn.focus();
  });
}
