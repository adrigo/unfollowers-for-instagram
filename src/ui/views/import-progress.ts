import { t } from '../../i18n';
import {
  applyWhitelist,
  getWhitelist,
  setCachedFollowings,
  setWhitelist,
  validateAndParseCacheData,
} from '../../storage';
import type { UserNode } from '../../types';
import { progressViewHtml, setupProgressView } from '../components/progress-view';
import { setElementHTML } from '../html';
import { renderError } from './error';

export function loadCacheWithScanAnimation(
  file: File,
  bodyEl: HTMLElement,
  dsUserId: string,
  onLoaded: (users: UserNode[]) => void,
  onBack: () => void
) {
  setElementHTML(
    bodyEl,
    progressViewHtml({ title: t('import.title'), status: t('import.reading'), initialPercent: 25 })
  );
  const progress = setupProgressView(bodyEl);

  const reader = new FileReader();
  reader.onload = (event) => {
    if (!bodyEl.isConnected) return;
    const content = event.target?.result as string;
    const result = validateAndParseCacheData(content);

    if (result.error || !result.data) {
      renderError(bodyEl, t('import.failedTitle'), result.error ?? t('import.unknownError'), {
        label: t('app.back'),
        onClick: onBack,
      });
      return;
    }
    const mergedWhitelist = new Set<string>(getWhitelist(dsUserId));
    if (result.data.whitelistedIds) {
      for (const id of result.data.whitelistedIds) mergedWhitelist.add(id);
      setWhitelist(dsUserId, mergedWhitelist);
    }
    const importedUsers = applyWhitelist(result.data.users, mergedWhitelist);

    progress.setPercent(70);
    progress.setStatus(t('import.loading', { count: importedUsers.length }));

    setCachedFollowings(dsUserId, importedUsers, result.data.timestamp);

    setTimeout(() => {
      if (!bodyEl.isConnected) return;
      progress.setPercent(100);
      progress.setStatus(t('import.finalizing'));

      setTimeout(() => {
        if (!bodyEl.isConnected) return;
        onLoaded(importedUsers);
      }, 250);
    }, 300);
  };

  reader.onerror = () => {
    if (!bodyEl.isConnected) return;
    renderError(bodyEl, t('import.failedTitle'), t('import.readError'), { label: t('app.back'), onClick: onBack });
  };

  reader.readAsText(file);
}
