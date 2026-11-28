import { filterUsers, sortUsers } from '../../../filters';
import { t } from '../../../i18n';
import { estimateBulkUnfollowMs, formatCountdown, UNFOLLOW_BREAK_EVERY, UNFOLLOW_BREAK_MS } from '../../../pacing';
import {
  DAILY_UNFOLLOW_LIMIT,
  getBlockCooldown,
  getRecentUnfollowCount,
  getUnfollowHistory,
  getWhitelist,
  recordBlockCooldown,
  recordUnfollow,
  setCachedFollowings,
  setWhitelist,
} from '../../../storage';
import type { SortOption, UserFilterState, UserNode } from '../../../types';
import { unfollowUser } from '../../../unfollow';
import { bulkBannerHtml, setupBulkBanner } from '../../components/bulk-banner';
import { showDialog } from '../../components/dialog';
import { filterPanelHtml, setupFilterPanel } from '../../components/filter-panel';
import { setupSortDropdown, sortDropdownHtml } from '../../components/sort-dropdown';
import { statsPanelHtml, updateStatsPanel } from '../../components/stats-panel';
import { createCardCache, setUnfollowButtonState, syncCardState } from '../../components/user-card';
import { html, query, type SafeHtml, setElementHTML } from '../../html';
import { BADGE_SPRITE, ICONS } from '../../icons';
import { type BulkUnfollowResult, createBulkUnfollow } from './bulk-unfollow';
import { downloadCacheExport } from './export';
import { computeVirtualRange } from './virtual-window';

export interface ListActions {
  onScanFresh: () => void;
  onImport: () => void;
}

export interface ListViewState {
  filterState: UserFilterState;
  sortBy: SortOption;
  isGridView: boolean;
  search: string;
  selectedUserIds: Set<string>;
}

export function renderList(
  bodyEl: HTMLElement,
  initialUsers: UserNode[],
  dsUserId: string,
  actions: ListActions,
  notice?: string,
  initialState?: ListViewState
): { cancelBulk: () => void; getState: () => ListViewState } {
  let activeUsers = [...initialUsers];
  const filterState: UserFilterState = initialState
    ? { ...initialState.filterState }
    : {
        showNonFollowers: true,
        showFollowers: false,
        showFans: false,
        showWhitelisted: true,
        showVerified: true,
        showPrivate: true,
        showNewUnfollowersOnly: false,
      };
  let currentSortBy: SortOption = initialState?.sortBy ?? 'unfollowed-recent';
  let isGridView = initialState?.isGridView ?? false;

  const bulk = createBulkUnfollow();
  const selectedUserIds = new Set<string>(initialState?.selectedUserIds);

  setElementHTML(
    bodyEl,
    html`
    <div class="iu-layout-wrapper">
      ${BADGE_SPRITE}
      <div class="iu-sidebar">
        <!-- Full-Width Search Bar -->
        <div class="iu-sidebar-section iu-search-section">
          <div class="iu-sidebar-title">${t('list.searchTitle')}</div>
          <input type="text" class="iu-search-input" id="iu-search" placeholder="${t('list.searchPlaceholder')}" />
        </div>

        <!-- Full-Width Unfollow Action Button -->
        <div class="iu-sidebar-section iu-unfollow-section">
          <button class="iu-btn-export" id="iu-bulk-unfollow-btn" disabled>${t('list.unfollowCount', { count: 0 })}</button>
        </div>

        <!-- Mobile Drawer Toggle Button (Visible on mobile screens) -->
        <button class="iu-btn-export iu-drawer-toggle-btn" id="iu-drawer-toggle" aria-expanded="false" aria-controls="iu-sidebar-drawer">
          <span>${t('list.filtersAndOptions')}</span>
          <span class="iu-arrow" id="iu-drawer-arrow">▼</span>
        </button>

        <!-- Collapsible Drawer Container (Always visible on desktop, collapsed by default on mobile) -->
        <div class="iu-sidebar-drawer" id="iu-sidebar-drawer">
          <!-- Quick Controls (Grid View, New Scan, Import, Export) -->
          <div class="iu-sidebar-section iu-sidebar-actions">
            <div class="iu-btn-group">
              <button class="iu-btn-export" id="iu-layout-btn">${isGridView ? t('list.listView') : t('list.gridView')}</button>
              <button class="iu-btn-export" id="iu-sidebar-scan-btn">${t('list.newScan')}</button>
            </div>
            <div class="iu-btn-group">
              <button class="iu-btn-export" id="iu-import-btn">${t('list.import')}</button>
              <button class="iu-btn-export" id="iu-export-btn">${t('list.export')}</button>
            </div>
          </div>

          <div class="iu-sidebar-section">
            <div class="iu-sidebar-title">${t('list.sortByTitle')}</div>
            ${sortDropdownHtml(currentSortBy)}
          </div>

          <div class="iu-sidebar-section">
            <div class="iu-sidebar-title">${t('list.filtersTitle')}</div>
            ${filterPanelHtml(filterState)}
          </div>

          <div class="iu-sidebar-section iu-stats-section">
            <div class="iu-sidebar-title">${t('list.statsTitle')}</div>
            ${statsPanelHtml()}
          </div>
        </div>
      </div>

      <div class="iu-content-area">
        ${bulkBannerHtml()}

        ${notice && html`<div class="iu-scan-warning"><strong>${t('list.warningLabel')}</strong> ${notice}</div>`}

        <!-- Selection controller & counter -->
        <div class="iu-content-header">
          <label class="iu-filter-label">
            <input type="checkbox" id="iu-select-all" />
            <span class="iu-select-all-text">${t('list.selectAllVisible')}</span>
          </label>
          <span class="iu-count-text" id="iu-count-text">${t('list.loading')}</span>
        </div>

        <!-- The scrollable list view, rendered by updateUIList -->
        <div class="iu-list-container" id="iu-list"></div>
      </div>

      <div class="iu-toast" id="iu-toast" role="status" aria-live="polite"></div>
    </div>
  `
  );

  const listEl = query(bodyEl, '#iu-list');
  const toastEl = query(bodyEl, '#iu-toast');
  const searchInput = query<HTMLInputElement>(bodyEl, '#iu-search');
  if (initialState?.search) searchInput.value = initialState.search;
  if (isGridView) listEl.classList.add('grid-view');
  const countTextEl = query(bodyEl, '#iu-count-text');
  const importBtn = query<HTMLButtonElement>(bodyEl, '#iu-import-btn');
  const exportBtn = query<HTMLButtonElement>(bodyEl, '#iu-export-btn');
  const layoutBtn = query<HTMLButtonElement>(bodyEl, '#iu-layout-btn');
  const bulkUnfollowBtn = query<HTMLButtonElement>(bodyEl, '#iu-bulk-unfollow-btn');
  const selectAllCheck = query<HTMLInputElement>(bodyEl, '#iu-select-all');

  const filterInputs = setupFilterPanel(bodyEl, filterState, () => updateUIList());
  const sortDropdown = setupSortDropdown(bodyEl, (sortBy) => {
    currentSortBy = sortBy;
    updateUIList();
  });
  const banner = setupBulkBanner(bodyEl, {
    onPauseToggle: () => banner.setPaused(bulk.togglePause()),
    onCancel: () => bulk.cancel(),
  });
  const cards = createCardCache();

  // Filtered reference for exports and bulk actions
  let currentFilteredList: UserNode[] = [];
  const OVERSCAN_PX = 250;
  let lastRangeStart = -1;
  let lastRangeEnd = -1;
  let measuredRowHeight = 0;

  const topSpacer = document.createElement('div');
  topSpacer.className = 'iu-virtual-spacer';
  topSpacer.setAttribute('aria-hidden', 'true');

  const bottomSpacer = document.createElement('div');
  bottomSpacer.className = 'iu-virtual-spacer';
  bottomSpacer.setAttribute('aria-hidden', 'true');

  const getLayoutMetrics = () => {
    const style = getComputedStyle(listEl);
    const gap = Number.parseFloat(style.rowGap || style.gap) || 12;
    let columns = 1;
    if (isGridView) {
      const cols = style.gridTemplateColumns.split(' ').filter((s) => s.endsWith('px')).length;
      columns = Math.max(1, cols);
    }
    const rowHeight = measuredRowHeight || (isGridView ? 150 : 58);
    return { columns, rowHeight, gap };
  };

  const renderVirtualWindow = (force = false) => {
    if (currentFilteredList.length === 0) return;

    const { columns, rowHeight, gap } = getLayoutMetrics();
    const range = computeVirtualRange({
      scrollTop: listEl.scrollTop,
      viewportHeight: listEl.clientHeight || 500,
      totalItems: currentFilteredList.length,
      columns,
      rowHeight,
      gap,
      overscanPx: OVERSCAN_PX,
    });

    if (!force && range.startIndex === lastRangeStart && range.endIndex === lastRangeEnd) {
      return;
    }
    lastRangeStart = range.startIndex;
    lastRangeEnd = range.endIndex;

    const slice = currentFilteredList.slice(range.startIndex, range.endIndex);
    const cardEls = cards.getCards(slice);
    const fragment = document.createDocumentFragment();

    if (range.topHeight > 0) {
      topSpacer.style.height = `${range.topHeight}px`;
      fragment.append(topSpacer);
    }
    slice.forEach((user, i) => {
      syncCardState(cardEls[i], selectedUserIds.has(user.id), bulk.isRunning);
      fragment.append(cardEls[i]);
    });
    if (range.bottomHeight > 0) {
      bottomSpacer.style.height = `${range.bottomHeight}px`;
      fragment.append(bottomSpacer);
    }

    listEl.replaceChildren(fragment);

    // Refine row height from the real rendered card once per layout mode
    if (!measuredRowHeight && cardEls[0]) {
      const realHeight = cardEls[0].getBoundingClientRect().height;
      if (realHeight > 0 && Math.abs(realHeight - rowHeight) > 1) {
        measuredRowHeight = realHeight;
        renderVirtualWindow(true);
      }
    }
  };

  let scrollRaf = 0;
  listEl.addEventListener(
    'scroll',
    () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        if (listEl.isConnected) renderVirtualWindow(false);
      });
    },
    { passive: true }
  );

  if (typeof ResizeObserver !== 'undefined') {
    const resizeObserver = new ResizeObserver(() => {
      if (!listEl.isConnected) {
        resizeObserver.disconnect();
        return;
      }
      measuredRowHeight = 0;
      renderVirtualWindow(true);
    });
    resizeObserver.observe(listEl);
  }

  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const showToast = (message: string) => {
    toastEl.textContent = message;
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (toastEl.isConnected) toastEl.classList.remove('visible');
    }, 2600);
  };

  const updateBulkButton = () => {
    bulkUnfollowBtn.disabled = selectedUserIds.size === 0;
    bulkUnfollowBtn.textContent = t('list.unfollowCount', { count: selectedUserIds.size });
  };

  const setBulkInputsDisabled = (disabled: boolean) => {
    for (const el of [selectAllCheck, searchInput, ...filterInputs, layoutBtn, importBtn, exportBtn]) {
      el.disabled = disabled;
    }
    const langSelect = document.getElementById('iu-lang-select') as HTMLSelectElement | null;
    if (langSelect) langSelect.disabled = disabled;
    sortDropdown.setDisabled(disabled);
  };

  // Fans and whitelisted accounts can't be unfollowed, so they're never selectable
  const getSelectableVisible = () => currentFilteredList.filter((u) => !u.isFan && !u.isWhitelisted);

  const syncSelectAllState = () => {
    const selectable = getSelectableVisible();
    selectAllCheck.checked = selectable.length > 0 && selectable.every((u) => selectedUserIds.has(u.id));
  };

  const updateCountText = () => {
    // The list mixes accounts you follow with fans, so report both totals separately
    const fanCount = activeUsers.filter((u) => u.isFan).length;
    const followingCount = activeUsers.length - fanCount;
    countTextEl.textContent =
      fanCount > 0
        ? t('list.showingWithFans', {
            shown: currentFilteredList.length,
            total: activeUsers.length,
            following: followingCount,
            fans: fanCount,
          })
        : t('list.showing', { shown: currentFilteredList.length, total: activeUsers.length });
  };

  const updateUIList = () => {
    const searchVal = searchInput.value;
    currentFilteredList = sortUsers(filterUsers(activeUsers, filterState, searchVal), currentSortBy);

    // Unselect accounts hidden by a sidebar filter, so bulk unfollow only acts on what the
    // filters show. Search is ignored here: it only hides cards while typing.
    if (selectedUserIds.size > 0) {
      const filterOnlyUsers = searchVal.trim() ? filterUsers(activeUsers, filterState, '') : currentFilteredList;
      const matchingFilters = new Set(filterOnlyUsers.map((u) => u.id));
      for (const id of selectedUserIds) {
        if (!matchingFilters.has(id)) selectedUserIds.delete(id);
      }
    }
    updateBulkButton();
    updateCountText();

    lastRangeStart = -1;
    lastRangeEnd = -1;
    listEl.scrollTop = 0;

    if (currentFilteredList.length === 0) {
      setElementHTML(
        listEl,
        html`
        <div class="iu-empty-list">
          ${t('list.empty')}
        </div>
      `
      );
      syncSelectAllState();
      return;
    }

    renderVirtualWindow(true);
    syncSelectAllState();
  };

  const refresh = () => {
    updateUIList();
    updateStatsPanel(bodyEl, activeUsers);
  };

  // After unfollowing, drop the account; if it follows you, it becomes a fan instead
  const applyUnfollow = (id: string) => {
    activeUsers = activeUsers.flatMap((u) => {
      if (u.id !== id) return [u];
      return u.followsViewer ? [{ ...u, isFan: true, isNew: false }] : [];
    });
    selectedUserIds.delete(id);
    cards.delete(id);
  };

  const findCardButton = (id: string) =>
    listEl.querySelector<HTMLButtonElement>(`.iu-unfollow-btn[data-id="${CSS.escape(id)}"]`);

  // Safety notices for single/bulk unfollow confirmation dialogs
  const buildUnfollowWarnings = (plannedCount: number): SafeHtml | null => {
    const warnings: SafeHtml[] = [];
    const cooldown = getBlockCooldown(dsUserId);
    if (cooldown) {
      const mins = Math.max(1, Math.ceil((cooldown.until - Date.now()) / 60_000));
      const reason = t(cooldown.reason === 'scan' ? 'cooldown.source.scan' : 'cooldown.source.unfollow');
      const minsLabel = t(mins === 1 ? 'cooldown.moreMinutes' : 'cooldown.moreMinutesPlural', { count: mins });
      warnings.push(
        html`<br><br><strong>${t('dialog.cooldownActive')}</strong> ${t('dialog.cooldownBody', { reason })} <strong>${minsLabel}</strong> ${t('dialog.cooldownEnd')}`
      );
    }
    const recent = getRecentUnfollowCount(getUnfollowHistory(dsUserId));
    if (recent >= DAILY_UNFOLLOW_LIMIT || recent + plannedCount > DAILY_UNFOLLOW_LIMIT) {
      const acctWord = t(recent === 1 ? 'dialog.dailyLimitAccount' : 'dialog.dailyLimitAccounts');
      warnings.push(
        html`<br><br><strong>${t('dialog.dailyLimitTitle')}</strong> ${t('dialog.dailyLimitBody')} <strong>${recent}</strong> ${acctWord} ${t('dialog.dailyLimitMid')} <strong>${t('dialog.perDay', { limit: DAILY_UNFOLLOW_LIMIT })}</strong> ${t('dialog.dailyLimitEnd')}`
      );
    }
    return warnings.length > 0 ? html`${warnings}` : null;
  };

  // Single unfollow from a card's button
  const triggerUnfollow = async (user: UserNode, btn: HTMLButtonElement) => {
    btn.disabled = true;
    setUnfollowButtonState(btn, 'pending');
    try {
      const res = await unfollowUser(user);
      if (res.ok) {
        setUnfollowButtonState(btn, 'done');
        recordUnfollow(dsUserId);
        applyUnfollow(user.id);
        setCachedFollowings(dsUserId, activeUsers);
        setTimeout(() => {
          if (listEl.isConnected && !bulk.isRunning) refresh();
        }, 800);
      } else {
        if (res.status === 429) {
          showDialog(bodyEl, {
            icon: ICONS.warning,
            title: t('dialog.rateLimitTitle'),
            message: t('dialog.rateLimitBody'),
          });
        } else if (res.blocked) {
          recordBlockCooldown(dsUserId, 'unfollow');
          showDialog(bodyEl, {
            icon: ICONS.warning,
            title: t('dialog.restrictTitle'),
            message: t('dialog.restrictBody'),
          });
        }
        throw new Error('API Error');
      }
    } catch (err) {
      btn.disabled = false;
      setUnfollowButtonState(btn, 'ready');
      if (!(err instanceof Error) || err.message !== 'API Error') {
        showDialog(bodyEl, {
          icon: ICONS.warning,
          title: t('dialog.unfollowFailedTitle'),
          message: t('dialog.unfollowFailedBody', { username: user.username }),
        });
      }
    }
  };

  // Replace broken avatars (expired CDN URLs from old caches or imports) with a placeholder.
  // 'error' does not bubble, so listen in the capture phase.
  listEl.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (img instanceof HTMLImageElement && img.classList.contains('iu-avatar')) {
        img.removeAttribute('src');
        img.alt = '';
        img.classList.add('iu-avatar-fallback');
      }
    },
    true
  );

  // Card checkboxes (delegated)
  listEl.addEventListener('change', (e) => {
    const target = e.target as HTMLElement;
    if (target.classList.contains('iu-user-checkbox')) {
      const id = target.getAttribute('data-id')!;
      const checked = (target as HTMLInputElement).checked;
      if (checked) {
        selectedUserIds.add(id);
      } else {
        selectedUserIds.delete(id);
      }
      target.closest('.iu-user-card')?.classList.toggle('selected', checked);
      updateBulkButton();
      syncSelectAllState();
    }
  });

  // Card Unfollow & Whitelist buttons (delegated)
  listEl.addEventListener('click', async (e) => {
    const target = e.target as HTMLElement;
    const whitelistBtn = target.closest<HTMLButtonElement>('.iu-whitelist-btn');
    if (whitelistBtn && !bulk.isRunning) {
      const id = whitelistBtn.getAttribute('data-id');
      if (!id) return;
      const user = activeUsers.find((u) => u.id === id);
      const whitelist = new Set(getWhitelist(dsUserId));
      const willWhitelist = !whitelist.has(id);
      if (willWhitelist) {
        whitelist.add(id);
        selectedUserIds.delete(id);
      } else {
        whitelist.delete(id);
      }
      setWhitelist(dsUserId, whitelist);
      let updatedUser: UserNode | undefined;
      activeUsers = activeUsers.map((u) => {
        if (u.id !== id) return u;
        updatedUser = { ...u, isWhitelisted: willWhitelist };
        return updatedUser;
      });
      cards.delete(id);

      const oldCard = whitelistBtn.closest<HTMLElement>('.iu-user-card');
      const idx = currentFilteredList.findIndex((u) => u.id === id);
      const stillMatches = updatedUser ? filterUsers([updatedUser], filterState, searchInput.value).length > 0 : false;

      if (updatedUser && stillMatches && idx !== -1 && oldCard) {
        currentFilteredList[idx] = updatedUser;
        const [newCard] = cards.getCards([updatedUser]);
        syncCardState(newCard, selectedUserIds.has(id), bulk.isRunning);
        oldCard.replaceWith(newCard);
        updateBulkButton();
        syncSelectAllState();
        updateStatsPanel(bodyEl, activeUsers);
      } else if (!stillMatches && idx !== -1 && oldCard) {
        currentFilteredList.splice(idx, 1);
        updateBulkButton();
        updateCountText();
        syncSelectAllState();
        updateStatsPanel(bodyEl, activeUsers);
        if (currentFilteredList.length === 0) {
          updateUIList();
        } else {
          renderVirtualWindow(true);
        }
      } else {
        refresh();
      }

      const label = user ? `@${user.username}` : t('toast.accountFallback');
      showToast(t(willWhitelist ? 'toast.whitelisted' : 'toast.unwhitelisted', { label }));
      return;
    }

    if (target.classList.contains('iu-unfollow-btn') && !bulk.isRunning) {
      const user = activeUsers.find((u) => u.id === target.getAttribute('data-id'));
      if (!user || user.isWhitelisted) return;
      const guardNotice = buildUnfollowWarnings(1);
      const confirmed = await showDialog(bodyEl, {
        title: t('dialog.unfollowSingleTitle', { username: user.username }),
        message: html`${t('dialog.unfollowSingleBody')}${guardNotice}`,
        confirmLabel: t('card.unfollow'),
        cancelLabel: t('app.cancel'),
        danger: true,
      });
      // A bulk run may have started, or the list re-rendered, while the dialog was open
      if (confirmed && !bulk.isRunning && target.isConnected) {
        await triggerUnfollow(user, target as HTMLButtonElement);
      }
    }
  });

  selectAllCheck.addEventListener('change', () => {
    const isChecked = selectAllCheck.checked;
    for (const u of getSelectableVisible()) {
      if (isChecked) {
        selectedUserIds.add(u.id);
      } else {
        selectedUserIds.delete(u.id);
      }
    }
    listEl.querySelectorAll<HTMLInputElement>('.iu-user-checkbox').forEach((cb) => {
      const checked = selectedUserIds.has(cb.getAttribute('data-id')!);
      cb.checked = checked;
      cb.closest('.iu-user-card')?.classList.toggle('selected', checked);
    });
    updateBulkButton();
  });

  bulkUnfollowBtn.addEventListener('click', async () => {
    // In selection order, which follows the on-screen sort
    const byId = new Map(activeUsers.map((u) => [u.id, u]));
    const users = [...selectedUserIds].flatMap((id) => byId.get(id) ?? []);
    if (users.length === 0) return;

    const minutes = Math.max(1, Math.round(estimateBulkUnfollowMs(users.length) / 60_000));
    const guardNotice = buildUnfollowWarnings(users.length);
    const confirmed = await showDialog(bodyEl, {
      title: t(users.length === 1 ? 'dialog.unfollowBulkTitle' : 'dialog.unfollowBulkTitlePlural', {
        count: users.length,
      }),
      message: html`
        ${t('dialog.unfollowBulkBodyStart', {
          min: Math.round(UNFOLLOW_BREAK_MS.min / 60_000),
          max: Math.round(UNFOLLOW_BREAK_MS.max / 60_000),
          every: UNFOLLOW_BREAK_EVERY,
        })}
        <strong>${t(minutes === 1 ? 'dialog.minute' : 'dialog.minutes', { count: minutes })}</strong>. ${t('dialog.keepTabOpen')}${guardNotice}
      `,
      confirmLabel: t('card.unfollow'),
      cancelLabel: t('app.cancel'),
      danger: true,
    });
    if (!confirmed || bulk.isRunning) return;

    const preventExit = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', preventExit);

    banner.setPaused(false);
    banner.setVisible(true);
    bulkUnfollowBtn.disabled = true;
    setBulkInputsDisabled(true);
    listEl
      .querySelectorAll<HTMLInputElement | HTMLButtonElement>('.iu-user-checkbox, .iu-unfollow-btn, .iu-whitelist-btn')
      .forEach((el) => {
        el.disabled = true;
      });

    let result: BulkUnfollowResult;
    try {
      result = await bulk.run(users, {
        unfollow: unfollowUser,
        onAttempt: (user, index) => {
          banner.setText(
            t('bulk.unfollowingProgress', { current: index + 1, total: users.length, username: user.username })
          );
          const cardBtn = findCardButton(user.id);
          if (cardBtn) {
            cardBtn.disabled = true;
            setUnfollowButtonState(cardBtn, 'pending');
          }
        },
        onResult: (user, ok) => {
          const cardBtn = findCardButton(user.id);
          if (ok) {
            recordUnfollow(dsUserId);
            applyUnfollow(user.id);
          }
          if (cardBtn) setUnfollowButtonState(cardBtn, ok ? 'done' : 'failed');
          // Save progress in case the run is interrupted
          setCachedFollowings(dsUserId, activeUsers);
          updateStatsPanel(bodyEl, activeUsers);
        },
        onRateLimited: (user) => {
          banner.setPaused(true);
          const cardBtn = findCardButton(user.id);
          if (cardBtn) setUnfollowButtonState(cardBtn, 'ready');
          showDialog(bodyEl, {
            icon: ICONS.warning,
            title: t('dialog.bulkPausedTitle'),
            message: t('dialog.bulkPausedBody'),
          });
        },
        onBlocked: (user) => {
          recordBlockCooldown(dsUserId, 'unfollow');
          // The completion dialog reports the stop with the final counts
          console.warn(`[Unfollowers] Bulk unfollow stopped at @${user.username}: Instagram is restricting actions`);
        },
        onBreak: (remainingMs, done) => {
          banner.setText(
            t('bulk.breakProgress', { countdown: formatCountdown(remainingMs), done, total: users.length })
          );
        },
      });
    } finally {
      window.removeEventListener('beforeunload', preventExit);
    }

    // The overlay was closed or replaced mid-run: nothing left to update
    if (!listEl.isConnected) return;

    banner.setVisible(false);
    setBulkInputsDisabled(false);

    refresh();
    const counts = html`${t('dialog.bulkSucceeded')} <strong>${result.successCount}</strong><br>${t('dialog.bulkFailed')} <strong>${result.failCount}</strong>`;
    let title = t('dialog.bulkCompleteTitle');
    let message: SafeHtml = counts;
    if (result.cancelled) {
      title = t('dialog.bulkCancelledTitle');
    } else if (result.blocked) {
      title = t('dialog.bulkStoppedTitle');
      message = html`${counts}<br><br>${t('dialog.bulkStoppedBody')}`;
    }
    showDialog(bodyEl, { title, message });
  });

  layoutBtn.addEventListener('click', () => {
    isGridView = !isGridView;
    layoutBtn.textContent = isGridView ? t('list.listView') : t('list.gridView');
    listEl.classList.toggle('grid-view', isGridView);
    measuredRowHeight = 0;
    listEl.scrollTop = 0;
    renderVirtualWindow(true);
  });

  // Debounced so typing doesn't re-render the list on every keystroke
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (listEl.isConnected) updateUIList();
    }, 150);
  });

  exportBtn.addEventListener('click', () => downloadCacheExport(dsUserId, activeUsers, getWhitelist(dsUserId)));
  importBtn.addEventListener('click', actions.onImport);
  query(bodyEl, '#iu-sidebar-scan-btn').addEventListener('click', () => {
    bulk.cancel();
    actions.onScanFresh();
  });

  // Mobile drawer toggle
  const sidebarDrawer = query(bodyEl, '#iu-sidebar-drawer');
  const drawerToggle = query(bodyEl, '#iu-drawer-toggle');
  const drawerArrow = query(bodyEl, '#iu-drawer-arrow');
  drawerToggle.addEventListener('click', () => {
    const isExpanded = sidebarDrawer.classList.toggle('show-mobile');
    drawerToggle.setAttribute('aria-expanded', String(isExpanded));
    drawerArrow.textContent = isExpanded ? '▲' : '▼';
  });

  refresh();

  return {
    cancelBulk: () => bulk.cancel(),
    getState: () => ({
      filterState: { ...filterState },
      sortBy: currentSortBy,
      isGridView,
      search: searchInput.value,
      selectedUserIds: new Set(selectedUserIds),
    }),
  };
}
