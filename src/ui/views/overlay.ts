import { getLocale, isLocale, LOCALES, setLocale, t } from '../../i18n';
import { html, query, type SafeHtml, setElementHTML } from '../html';
import { ICONS } from '../icons';

const langSwitcherHtml = () => {
  const current = getLocale();
  return html`
    <div class="iu-lang-dropdown" id="iu-lang-dropdown">
      <button
        type="button"
        id="iu-lang-select"
        class="iu-lang-select"
        aria-haspopup="listbox"
        aria-expanded="false"
        aria-label="${t('app.language')}"
        title="${t('app.language')}"
      >${current.toUpperCase()}</button>
      <div class="iu-lang-menu" role="listbox" aria-label="${t('app.language')}">
        ${LOCALES.map(
          (code) =>
            html`<button type="button" class="iu-lang-option ${code === current && 'active'}" role="option" aria-selected="${String(code === current)}" data-lang="${code}">${code.toUpperCase()}</button>`
        )}
      </div>
    </div>
  `;
};

// The overlay card and its header; `content` fills the card below the header
const cardHtml = (appVersion: string, content: SafeHtml, compact = false) => html`
  <div class="iu-card ${compact && 'iu-card-compact'}" data-lang="${getLocale()}" role="dialog" aria-modal="true" aria-label="${t('app.title')}">
    <div class="iu-header">
      <div class="iu-title-group">
        <div class="iu-logo">${ICONS.appLogo}</div>
        <span class="iu-title">${t('app.title')}</span>
        <span class="iu-version-tag">v${appVersion}</span>
      </div>
      <div class="iu-header-actions">
        ${langSwitcherHtml()}
        <button type="button" class="iu-close-btn" id="iu-close-btn" aria-label="${t('app.close')}">&times;</button>
      </div>
    </div>
    ${content}
  </div>
`;

const bindLangSwitcher = (overlayEl: HTMLElement, onLocaleChange?: () => void) => {
  const dropdown = query(overlayEl, '#iu-lang-dropdown');
  const trigger = query<HTMLButtonElement>(overlayEl, '#iu-lang-select');
  const options = dropdown.querySelectorAll<HTMLButtonElement>('.iu-lang-option');

  const setOpen = (open: boolean) => {
    dropdown.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', String(open));
  };

  const applyLocale = (next: string) => {
    if (!isLocale(next) || next === getLocale()) return;
    setLocale(next);
    trigger.textContent = next.toUpperCase();
    options.forEach((opt) => {
      const active = opt.dataset.lang === next;
      opt.classList.toggle('active', active);
      opt.setAttribute('aria-selected', String(active));
    });
    overlayEl.querySelector('.iu-card')?.setAttribute('data-lang', next);
    query(overlayEl, '#iu-close-btn').setAttribute('aria-label', t('app.close'));
    trigger.setAttribute('aria-label', t('app.language'));
    trigger.setAttribute('title', t('app.language'));
    onLocaleChange?.();
  };

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (trigger.disabled) return;
    setOpen(!dropdown.classList.contains('open'));
  });

  // Popup -> overlay live sync
  trigger.addEventListener('iu-lang-sync', (e) => {
    if (trigger.disabled) return;
    setOpen(false);
    applyLocale(String((e as CustomEvent).detail ?? ''));
  });

  options.forEach((opt) => {
    opt.addEventListener('click', () => {
      setOpen(false);
      applyLocale(opt.dataset.lang ?? '');
    });
  });

  const closeOnOutsideClick = (e: MouseEvent) => {
    if (!dropdown.isConnected) {
      document.removeEventListener('click', closeOnOutsideClick);
      return;
    }
    if (!dropdown.contains(e.target as Node)) setOpen(false);
  };
  document.addEventListener('click', closeOnOutsideClick);
};

// Render the main card into the overlay and return its body, where views are rendered
export function renderOverlayCard(
  overlayEl: HTMLElement,
  appVersion: string,
  onClose: () => void,
  onLocaleChange?: () => void
): HTMLElement {
  setElementHTML(overlayEl, cardHtml(appVersion, html`<div class="iu-body" id="iu-body"></div>`));
  query(overlayEl, '#iu-close-btn').addEventListener('click', onClose);
  bindLangSwitcher(overlayEl, onLocaleChange);
  return query(overlayEl, '#iu-body');
}

// Shown instead of the main card when there's no Instagram session cookie
export function renderLoginRequired(overlayEl: HTMLElement, appVersion: string, onClose: () => void) {
  const render = () => {
    setElementHTML(
      overlayEl,
      cardHtml(
        appVersion,
        html`
          <div class="iu-login">
            ${ICONS.lock}
            <div>
              <h3 class="iu-login-title">${t('login.title')}</h3>
              <p class="iu-login-text">${t('login.text')}</p>
            </div>
            <button id="iu-login-close-btn" class="iu-btn-export iu-btn-primary iu-btn-login">${t('login.cta')}</button>
          </div>
        `,
        true
      )
    );
    query(overlayEl, '#iu-close-btn').addEventListener('click', onClose);
    query(overlayEl, '#iu-login-close-btn').addEventListener('click', onClose);
    bindLangSwitcher(overlayEl, render);
  };
  render();
}
