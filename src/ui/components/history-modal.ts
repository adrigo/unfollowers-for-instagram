import { t } from '../../i18n';
import { clearUnfollowLog, formatCacheAge, getUnfollowLog } from '../../storage';
import { html, query, setElementHTML } from '../html';

// Modal displaying the local log of recently unfollowed accounts so users can revisit profiles.
export function showHistoryModal(root: HTMLElement, dsUserId: string, onCleared?: () => void): void {
  root.querySelector('.iu-history-dialog')?.remove();

  const dialog = document.createElement('div');
  dialog.className = 'iu-dialog iu-history-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', t('history.title'));

  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const close = () => {
    dialog.remove();
    if (previousFocus?.isConnected) previousFocus.focus();
  };

  const render = () => {
    const entries = getUnfollowLog(dsUserId);
    setElementHTML(
      dialog,
      html`
        <div class="iu-dialog-panel iu-history-panel">
          <div class="iu-history-header">
            <div class="iu-history-title-group">
              <h3 class="iu-history-title">${t('history.title')}</h3>
              ${entries.length > 0 && html`<span class="iu-history-count">${t('history.count', { count: entries.length })}</span>`}
            </div>
            <button type="button" class="iu-close-btn" data-history-close aria-label="${t('app.close')}">&times;</button>
          </div>
          <div class="iu-history-list">
            ${
              entries.length === 0
                ? html`<div class="iu-history-empty">${t('history.empty')}</div>`
                : entries.map(
                    (entry) => html`
                      <div class="iu-history-row">
                        <div class="iu-history-user">
                          <a
                            class="iu-username"
                            href="https://www.instagram.com/${encodeURIComponent(entry.username)}/"
                            target="_blank"
                            rel="noopener noreferrer"
                          >@${entry.username}</a>
                          ${entry.fullName && html`<span class="iu-fullname">${entry.fullName}</span>`}
                        </div>
                        <span class="iu-history-time">${formatCacheAge(entry.timestamp)}</span>
                      </div>
                    `
                  )
            }
          </div>
          <div class="iu-history-actions">
            ${entries.length > 0 && html`<button type="button" class="iu-btn-export iu-btn-danger" data-history-clear>${t('history.clear')}</button>`}
            <button type="button" class="iu-btn-export" data-history-close-btn>${t('app.close')}</button>
          </div>
        </div>
      `
    );

    query<HTMLButtonElement>(dialog, '[data-history-close]').addEventListener('click', close);
    const closeBtn = query<HTMLButtonElement>(dialog, '[data-history-close-btn]');
    closeBtn.addEventListener('click', close);
    dialog.querySelector<HTMLButtonElement>('[data-history-clear]')?.addEventListener('click', () => {
      clearUnfollowLog(dsUserId);
      onCleared?.();
      render();
    });
    closeBtn.focus();
  };

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      close();
    }
  });

  root.appendChild(dialog);
  render();
}
