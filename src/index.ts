import { version as PKG_VERSION } from '../package.json';
import { fetchFollowings, getCookie, ScanBlockedError } from './api';
import { t } from './i18n';
import { estimatePhaseShare, expectedTotalsFromCache, overallProgressPercent } from './progress';
import {
  applyWhitelist,
  computeScanDiff,
  getBlockCooldown,
  getCachedFollowings,
  getScanHistory,
  getScanWarning,
  getWhitelist,
  mergeCacheWithFreshScan,
  recordBlockCooldown,
  recordScan,
  type ScanWarning,
  setCachedFollowings,
} from './storage';
import CSS_STYLES from './styles.css';
import type { CacheData, ScanDiff, UserNode } from './types';
import {
  loadCacheWithScanAnimation,
  renderCachePrompt,
  renderError,
  renderList,
  renderLoginRequired,
  renderOverlayCard,
  renderScanCooldownPrompt,
  renderScanning,
} from './ui';
import { closeActiveDialog } from './ui/components/dialog';

const appVersion =
  typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest
    ? chrome.runtime.getManifest().version
    : PKG_VERSION;

// Replace any overlay left by a previous launch with a fresh one and its stylesheet
const mountOverlay = () => {
  const existing = document.getElementById('iu-overlay');
  if (existing) {
    existing.dispatchEvent(new CustomEvent('iu-unmount'));
    existing.remove();
  }
  document.getElementById('iu-styles')?.remove();

  const styleEl = document.createElement('style');
  styleEl.id = 'iu-styles';
  styleEl.textContent = CSS_STYLES;
  document.head.appendChild(styleEl);

  const overlayEl = document.createElement('div');
  overlayEl.id = 'iu-overlay';
  document.body.appendChild(overlayEl);

  return {
    overlayEl,
    unmount: () => {
      overlayEl.remove();
      styleEl.remove();
    },
  };
};

(async () => {
  if (location.hostname !== 'www.instagram.com') {
    alert(t('app.wrongHost'));
    return;
  }

  const ds_user_id = getCookie('ds_user_id');

  if (!ds_user_id) {
    const { overlayEl, unmount } = mountOverlay();
    renderLoginRequired(overlayEl, appVersion, unmount);
    return;
  }

  let scanAbortController: AbortController | null = null;
  let currentListController: ReturnType<typeof renderList> | null = null;
  let rerenderView: (() => void) | null = null;

  const { overlayEl, unmount } = mountOverlay();
  const bodyEl = renderOverlayCard(
    overlayEl,
    appVersion,
    () => cleanup(),
    () => rerenderView?.()
  );

  // Prevent scroll chaining when interacting with overlay backdrop
  overlayEl.addEventListener(
    'wheel',
    (e) => {
      const card = overlayEl.querySelector('.iu-card');
      if (card && !card.contains(e.target as Node)) {
        e.preventDefault();
      }
    },
    { passive: false }
  );
  overlayEl.addEventListener(
    'touchmove',
    (e) => {
      const card = overlayEl.querySelector('.iu-card');
      if (card && !card.contains(e.target as Node)) {
        e.preventDefault();
      }
    },
    { passive: false }
  );

  // Store original overflow values to allow proper restoration
  if (document.body.dataset.iuOriginalOverflow === undefined) {
    document.body.dataset.iuOriginalOverflow = document.body.style.overflow || '';
  }
  if (document.documentElement.dataset.iuOriginalOverflow === undefined) {
    document.documentElement.dataset.iuOriginalOverflow = document.documentElement.style.overflow || '';
  }

  // Freeze background page scrolling
  document.body.style.overflow = 'hidden';
  document.documentElement.style.overflow = 'hidden';

  const isTextEntryTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable) return true;
    if (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
    if (target instanceof HTMLInputElement) {
      return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file'].includes(target.type);
    }
    return false;
  };

  // Keyboard shortcuts (capture phase on window so instagram.com's own handlers don't swallow / or Esc)
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (closeActiveDialog(bodyEl)) {
        e.stopPropagation();
        return;
      }
      const historyClose = overlayEl.querySelector<HTMLButtonElement>('[data-history-close]');
      if (historyClose) {
        e.stopPropagation();
        historyClose.click();
        return;
      }
      if (overlayEl.querySelector('#iu-lang-dropdown.open')) {
        e.stopPropagation();
        overlayEl.querySelector<HTMLElement>('#iu-lang-select')?.click();
        return;
      }
      if (overlayEl.querySelector('#iu-sort-options.show')) {
        e.stopPropagation();
        overlayEl.querySelector<HTMLElement>('#iu-sort-trigger')?.click();
        return;
      }
      const active = document.activeElement;
      if (active instanceof HTMLElement && overlayEl.contains(active) && isTextEntryTarget(active)) {
        e.stopPropagation();
        active.blur();
        return;
      }
      if (!currentListController?.isBulkRunning()) {
        e.stopPropagation();
        cleanup();
      }
      return;
    }

    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (isTextEntryTarget(e.target)) return;
      if (overlayEl.querySelector('.iu-dialog')) return;
      const searchInput = overlayEl.querySelector<HTMLInputElement>('#iu-search');
      if (searchInput && !searchInput.disabled) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        searchInput.focus();
        searchInput.select();
      }
    }
  };
  window.addEventListener('keydown', onKeyDown, true);

  // Close functionality
  const cleanup = () => {
    window.removeEventListener('keydown', onKeyDown, true);
    if (scanAbortController) {
      scanAbortController.abort();
      scanAbortController = null;
    }
    if (currentListController) {
      currentListController.cancelBulk();
      currentListController = null;
    }
    unmount();

    // Restore original background scrolling behavior
    if (document.body.dataset.iuOriginalOverflow !== undefined) {
      document.body.style.overflow = document.body.dataset.iuOriginalOverflow;
      delete document.body.dataset.iuOriginalOverflow;
    }
    if (document.documentElement.dataset.iuOriginalOverflow !== undefined) {
      document.documentElement.style.overflow = document.documentElement.dataset.iuOriginalOverflow;
      delete document.documentElement.dataset.iuOriginalOverflow;
    }
  };
  overlayEl.addEventListener('iu-unmount', cleanup, { once: true });

  // Render the list view, cancelling any bulk run owned by a previous list
  const showList = (users: UserNode[], notice?: string, preserveState = false, scanDiff?: ScanDiff) => {
    const savedState = preserveState ? currentListController?.getState() : undefined;
    currentListController?.cancelBulk();
    const hydrated = applyWhitelist(users, new Set(getWhitelist(ds_user_id)));
    rerenderView = () => showList(getCachedFollowings(ds_user_id)?.users ?? hydrated, notice, true);
    currentListController = renderList(
      bodyEl,
      hydrated,
      ds_user_id,
      {
        onScanFresh: requestScan,
        onImport: () => handleImport(() => showList(getCachedFollowings(ds_user_id)?.users ?? hydrated)),
      },
      notice,
      savedState,
      scanDiff
    );
  };

  // The cooldown prompt is also the only view reachable without a cache, so it owns
  // the Import entry point; a successful import lands on the list view.
  const showCooldownPrompt = (warning: ScanWarning, cache: CacheData | null) => {
    const rerender = () => showCooldownPrompt(warning, getCachedFollowings(ds_user_id));
    rerenderView = rerender;
    renderScanCooldownPrompt(
      bodyEl,
      warning,
      cache ? () => showList(cache.users) : null,
      () => handleImport(rerender),
      startScanning,
      cleanup
    );
  };

  // Every New Scan goes through here: within the cooldown window, ask before scanning again
  const requestScan = () => {
    const warning = getScanWarning(getScanHistory(ds_user_id), Date.now(), getBlockCooldown(ds_user_id));
    if (!warning) {
      startScanning();
      return;
    }
    currentListController?.cancelBulk();
    showCooldownPrompt(warning, getCachedFollowings(ds_user_id));
  };

  const startScanning = async () => {
    currentListController?.cancelBulk();
    currentListController = null;
    rerenderView = null;
    if (scanAbortController) {
      scanAbortController.abort();
    }
    scanAbortController = new AbortController();
    const signal = scanAbortController.signal;

    try {
      const progress = renderScanning(bodyEl);

      // Recorded at the start: a cancelled or failed scan has already sent requests
      recordScan(ds_user_id);

      // Previous scan: used as the expected list sizes for progress, then for the merge below
      const prevCache = getCachedFollowings(ds_user_id);
      const expected = expectedTotalsFromCache(prevCache);

      const { users: followedUsers, warning } = await fetchFollowings(
        ds_user_id,
        (scanned, phase, done) => {
          const isFollowers = phase === 'followers';
          const label = isFollowers ? t('scan.followers') : t('scan.following');

          // Following takes one request, followers ~25 accounts per request (see progress.ts)
          const phaseShare = estimatePhaseShare(scanned, expected[phase], done);
          progress.setPercent(overallProgressPercent(phase, phaseShare));
          progress.setStatus(t('scan.accountsStatus', { label, count: scanned.toLocaleString() }));
        },
        (waitMs, attempt, maxAttempts) => {
          progress.setStatus(t('scan.rateLimit', { seconds: Math.round(waitMs / 1000), attempt, max: maxAttempts }));
        },
        (waitMs) => {
          progress.setStatus(t('scan.shortBreak', { seconds: Math.round(waitMs / 1000) }));
        },
        signal
      );

      // Merge fresh scan results with previous cached entries to preserve unfollower metadata
      const mergedUsers = mergeCacheWithFreshScan(followedUsers, prevCache);
      // Skip diff summary if the scan was truncated (partial followers would skew counts)
      const scanDiff = warning ? undefined : (computeScanDiff(mergedUsers, prevCache) ?? undefined);

      // Save to local cache
      setCachedFollowings(ds_user_id, mergedUsers);

      // Render List View
      showList(mergedUsers, warning, false, scanDiff);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        console.log('Scan successfully aborted.');
        return;
      }
      console.error('Scan Error:', err);

      if (err instanceof ScanBlockedError) {
        recordBlockCooldown(ds_user_id, 'scan');
        const cache = getCachedFollowings(ds_user_id);
        const renderBlocked = () => {
          const listName = t(err.list === 'followers' ? 'scan.list.followers' : 'scan.list.following');
          renderError(
            bodyEl,
            t('scan.blockedTitle'),
            t(cache ? 'scan.blockedWithCache' : 'scan.blockedMessage', { list: listName }),
            cache
              ? { label: t('cache.useCache'), onClick: () => showList(cache.users) }
              : { label: t('app.close'), onClick: cleanup }
          );
        };
        rerenderView = renderBlocked;
        renderBlocked();
        return;
      }

      const errMsg = err instanceof Error ? err.message : t('scan.failedDefault');
      const renderScanErr = () =>
        renderError(bodyEl, t('scan.failedTitle'), errMsg, { label: t('scan.tryAgain'), onClick: startScanning });
      rerenderView = renderScanErr;
      renderScanErr();
    }
  };

  // Pick a JSON backup and load it; onBack restores the previous view if the import fails
  const handleImport = (onBack: () => void) => {
    let fileInput = document.getElementById('iu-import-input') as HTMLInputElement | null;
    if (!fileInput) {
      fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.id = 'iu-import-input';
      fileInput.accept = '.json';
      fileInput.hidden = true;
      overlayEl.appendChild(fileInput);
    }

    fileInput.onchange = () => {
      const file = fileInput.files?.[0];
      if (!file) return;

      currentListController?.cancelBulk();
      currentListController = null;
      rerenderView = null;
      loadCacheWithScanAnimation(file, bodyEl, ds_user_id, (users) => showList(users), onBack);
      fileInput.value = '';
    };

    fileInput.click();
  };

  // Check cache data
  const showCachePrompt = (cachedData: CacheData) => {
    rerenderView = () => showCachePrompt(cachedData);
    renderCachePrompt(
      bodyEl,
      cachedData,
      () => showList(cachedData.users),
      () => handleImport(() => showCachePrompt(cachedData)),
      requestScan
    );
  };

  const cachedData = getCachedFollowings(ds_user_id);
  if (cachedData) {
    showCachePrompt(cachedData);
  } else {
    requestScan();
  }
})();
