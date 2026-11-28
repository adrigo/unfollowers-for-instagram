import { t } from '../../i18n';
import { formatCacheAge } from '../../storage';
import type { CacheData } from '../../types';
import { promptHtml } from '../components/prompt';
import { html, query, setElementHTML } from '../html';
import { ICONS } from '../icons';

export function renderCachePrompt(
  bodyEl: HTMLElement,
  cachedData: CacheData,
  onUseCache: () => void,
  onImportCache: () => void,
  onScanFresh: () => void
) {
  const newScan = t('cache.newScan');
  const useCache = t('cache.useCache');
  const importLabel = t('cache.import');
  setElementHTML(
    bodyEl,
    promptHtml({
      icon: ICONS.cacheSync,
      title: t('cache.title'),
      text: html`
        ${t('cache.foundPrefix')} <strong>${t('cache.usersCount', { count: cachedData.users.length })}</strong> ${t('cache.foundSuffix', { age: formatCacheAge(cachedData.timestamp) })}
        <br>
        ${t('cache.instructions', { newScan, useCache, import: importLabel })}
      `,
      actions: html`
        <button id="iu-use-cache-btn" class="iu-btn-export iu-btn-primary">${useCache}</button>
        <button id="iu-import-cache-btn" class="iu-btn-export">${importLabel}</button>
        <button id="iu-scan-fresh-btn" class="iu-btn-export">${newScan}</button>
      `,
      footer: html`
        <div class="iu-callout iu-callout-note">
          <strong>${t('cache.noteLabel')}</strong> ${t('cache.noteText')}
        </div>
      `,
    })
  );

  query(bodyEl, '#iu-use-cache-btn').addEventListener('click', onUseCache);
  query(bodyEl, '#iu-import-cache-btn').addEventListener('click', onImportCache);
  query(bodyEl, '#iu-scan-fresh-btn').addEventListener('click', onScanFresh);
}
