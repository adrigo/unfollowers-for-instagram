import { getLocale, isLocale, LOCALES, setLocale, t } from '../../i18n';
import { html, query, type SafeHtml, setElementHTML } from '../html';
import { ICONS } from '../icons';

const langSwitcherHtml = () => {
  const current = getLocale();
  return html`
    <select id="iu-lang-select" class="iu-lang-select" aria-label="${t('app.language')}" title="${t('app.language')}">
      ${LOCALES.map((code) => html`<option value="${code}" ${code === current && 'selected'}>${code.toUpperCase()}</option>`)}
    </select>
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
  const select = query<HTMLSelectElement>(overlayEl, '#iu-lang-select');
  select.addEventListener('change', () => {
    if (!isLocale(select.value)) return;
    setLocale(select.value);
    overlayEl.querySelector('.iu-card')?.setAttribute('data-lang', select.value);
    query(overlayEl, '#iu-close-btn').setAttribute('aria-label', t('app.close'));
    select.setAttribute('aria-label', t('app.language'));
    select.setAttribute('title', t('app.language'));
    onLocaleChange?.();
  });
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
