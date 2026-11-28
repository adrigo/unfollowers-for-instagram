import { t } from '../../i18n';
import { DAILY_SCAN_LIMIT, formatCacheAge, SCAN_COOLDOWN_MS, type ScanWarning } from '../../storage';
import { promptHtml } from '../components/prompt';
import { html, query, setElementHTML } from '../html';
import { ICONS } from '../icons';

// Shown when New Scan is pressed shortly after a previous scan
export function renderScanCooldownPrompt(
  bodyEl: HTMLElement,
  warning: ScanWarning,
  onUseCache: (() => void) | null,
  onScanAnyway: () => void,
  onClose: () => void
) {
  const cooldownHours = SCAN_COOLDOWN_MS / 3_600_000;
  const remainingMinutes =
    warning.reason === 'blocked' ? Math.max(1, Math.ceil((warning.until - Date.now()) / 60_000)) : 0;

  const title =
    warning.reason === 'blocked'
      ? t('cooldown.blockedTitle')
      : warning.reason === 'recent'
        ? t('cooldown.recentTitle')
        : t('cooldown.dailyTitle');

  const text =
    warning.reason === 'blocked'
      ? html`${t('cooldown.blockedText', {
          source: t(warning.source === 'scan' ? 'cooldown.source.scan' : 'cooldown.source.unfollow'),
        })} <strong>${t(remainingMinutes === 1 ? 'cooldown.moreMinutes' : 'cooldown.moreMinutesPlural', {
          count: remainingMinutes,
        })}</strong>.`
      : warning.reason === 'recent'
        ? html`${t('cooldown.recentTextStart')} <strong>${formatCacheAge(warning.lastScanTime)}</strong>.
            ${t('cooldown.recentTextEnd', { hours: cooldownHours })}`
        : html`${t('cooldown.dailyTextStart')} <strong>${t('cooldown.dailyTimes', { count: warning.scansToday })}</strong> ${t('cooldown.dailyTextMid')}
            <strong>${formatCacheAge(warning.lastScanTime)}</strong>${t('cooldown.dailyTextEnd', {
              limit: DAILY_SCAN_LIMIT,
              hours: cooldownHours,
            })}`;

  setElementHTML(
    bodyEl,
    promptHtml({
      icon: warning.reason === 'blocked' ? ICONS.warning : ICONS.hourglass,
      title,
      text,
      actions: html`
        ${
          onUseCache
            ? html`<button id="iu-cooldown-cache-btn" class="iu-btn-export iu-btn-primary">${t('cache.useCache')}</button>`
            : html`<button id="iu-cooldown-close-btn" class="iu-btn-export">${t('app.close')}</button>`
        }
        <button id="iu-cooldown-scan-btn" class="iu-btn-export">${t('cooldown.scanAnyway')}</button>
      `,
    })
  );

  if (onUseCache) {
    query(bodyEl, '#iu-cooldown-cache-btn').addEventListener('click', onUseCache);
  } else {
    query(bodyEl, '#iu-cooldown-close-btn').addEventListener('click', onClose);
  }
  query(bodyEl, '#iu-cooldown-scan-btn').addEventListener('click', onScanAnyway);
}
