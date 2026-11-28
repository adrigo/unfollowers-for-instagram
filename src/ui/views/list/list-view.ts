import { filterUsers, sortUsers } from '../../../filters';
import { t } from '../../../i18n';
import { formatCacheAge, getWhitelist, setWhitelist } from '../../../storage';
import type { ScanDiff, SortOption, UserFilterState, UserNode } from '../../../types';
import { bulkBannerHtml, setupBulkBanner } from '../../components/bulk-banner';
import { filterPanelHtml, setupFilterPanel } from '../../components/filter-panel';
import { showHistoryModal } from '../../components/history-modal';
import { setupSortDropdown, sortDropdownHtml } from '../../components/sort-dropdown';
import { statsPanelHtml, updateStatsPanel } from '../../components/stats-panel';
import { createCardCache, syncCardState } from '../../components/user-card';
import { html, query, setElementHTML } from '../../html';
import { BADGE_SPRITE } from '../../icons';
import { createBulkUnfollow } from './bulk-unfollow';
import { downloadCacheExport } from './export';
import { confirmBulkUnfollow, confirmSingleUnfollow, type UnfollowFlowContext } from './unfollow-flow';
import { createVirtualList } from './virtual-list';

export interface ListActions {
  onScanFresh: () => void;
  onImport: () => void;
}

export interface ListViewState {
  filterState: UserFilterState;
  sortBy: SortOption;
  search: string;
  selectedUserIds: Set<string>;
  scanDiff?: ScanDiff;
}

export function renderList(
  bodyEl: HTMLElement,
  initialUsers: UserNode[],
  dsUserId: string,
  actions: ListActions,
  notice?: string,
  initialState?: ListViewState,
  scanDiff?: ScanDiff
): { cancelBulk: () => void; isBulkRunning: () => boolean; getState: () => ListViewState } {
  let activeUsers = [...initialUsers];
  let activeDiff: ScanDiff | undefined = scanDiff ?? initialState?.scanDiff;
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
          <!-- Quick Controls (New Scan, History, Import, Export) -->
          <div class="iu-sidebar-section iu-sidebar-actions">
            <div class="iu-btn-group">
              <button class="iu-btn-export" id="iu-sidebar-scan-btn">${t('list.newScan')}</button>
              <button class="iu-btn-export" id="iu-history-btn">${t('list.history')}</button>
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

        ${
          activeDiff &&
          html`
          <div class="iu-scan-diff" id="iu-scan-diff" role="status">
            <div class="iu-diff-body">
              <span class="iu-diff-label">${t('diff.sinceLastScan', { age: formatCacheAge(activeDiff.previousTimestamp) })}</span>
              <div class="iu-diff-chips">
                ${
                  activeDiff.newUnfollowers === 0 && activeDiff.newFollowers === 0
                    ? html`<span class="iu-diff-neutral">${t('diff.noChanges')}</span>`
                    : html`
                        ${
                          activeDiff.newUnfollowers > 0 &&
                          html`<span class="iu-diff-chip iu-diff-unfollowers">${t(activeDiff.newUnfollowers === 1 ? 'diff.newUnfollower' : 'diff.newUnfollowers', { count: activeDiff.newUnfollowers })}</span>`
                        }
                        ${
                          activeDiff.newFollowers > 0 &&
                          html`<span class="iu-diff-chip iu-diff-followers">${t(activeDiff.newFollowers === 1 ? 'diff.newFollower' : 'diff.newFollowers', { count: activeDiff.newFollowers })}</span>`
                        }
                      `
                }
              </div>
            </div>
            <div class="iu-diff-actions">
              ${activeDiff.newUnfollowers > 0 && html`<button type="button" class="iu-diff-view-btn" id="iu-diff-view-unfollowers">${t('diff.viewUnfollowers')}</button>`}
              <button type="button" class="iu-diff-close" id="iu-diff-dismiss" aria-label="${t('diff.dismiss')}">&times;</button>
            </div>
          </div>
        `
        }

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
  const countTextEl = query(bodyEl, '#iu-count-text');
  const historyBtn = query<HTMLButtonElement>(bodyEl, '#iu-history-btn');
  const importBtn = query<HTMLButtonElement>(bodyEl, '#iu-import-btn');
  const exportBtn = query<HTMLButtonElement>(bodyEl, '#iu-export-btn');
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

  const virtualList = createVirtualList({
    listEl,
    getItems: () => currentFilteredList,
    cards,
    syncCard: (cardEl, user) => syncCardState(cardEl, selectedUserIds.has(user.id), bulk.isRunning),
  });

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
    for (const el of [selectAllCheck, searchInput, ...filterInputs, historyBtn, importBtn, exportBtn]) {
      el.disabled = disabled;
    }
    const langSelect = document.getElementById('iu-lang-select') as HTMLButtonElement | null;
    if (langSelect) {
      langSelect.disabled = disabled;
      if (disabled) {
        document.getElementById('iu-lang-dropdown')?.classList.remove('open');
        langSelect.setAttribute('aria-expanded', 'false');
      }
    }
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
    virtualList.reset();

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

    virtualList.render(true);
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

  const unfollowCtx: UnfollowFlowContext = {
    bodyEl,
    listEl,
    dsUserId,
    bulk,
    banner,
    bulkUnfollowBtn,
    getActiveUsers: () => activeUsers,
    applyUnfollow,
    setBulkInputsDisabled,
    showToast,
    refresh,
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
          virtualList.render(true);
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
      await confirmSingleUnfollow(unfollowCtx, user, target as HTMLButtonElement);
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

  bulkUnfollowBtn.addEventListener('click', () => {
    // In selection order, which follows the on-screen sort
    const byId = new Map(activeUsers.map((u) => [u.id, u]));
    const users = [...selectedUserIds].flatMap((id) => byId.get(id) ?? []);
    void confirmBulkUnfollow(unfollowCtx, users);
  });

  // Debounced so typing doesn't re-render the list on every keystroke
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (listEl.isConnected) updateUIList();
    }, 150);
  });

  historyBtn.addEventListener('click', () => {
    showHistoryModal(bodyEl, dsUserId, () => showToast(t('history.cleared')));
  });
  exportBtn.addEventListener('click', () => downloadCacheExport(dsUserId, activeUsers, getWhitelist(dsUserId)));
  importBtn.addEventListener('click', actions.onImport);
  query(bodyEl, '#iu-sidebar-scan-btn').addEventListener('click', () => {
    bulk.cancel();
    actions.onScanFresh();
  });

  const diffBanner = bodyEl.querySelector<HTMLElement>('#iu-scan-diff');
  diffBanner?.querySelector<HTMLButtonElement>('#iu-diff-dismiss')?.addEventListener('click', () => {
    activeDiff = undefined;
    diffBanner.remove();
  });
  diffBanner?.querySelector<HTMLButtonElement>('#iu-diff-view-unfollowers')?.addEventListener('click', () => {
    filterState.showNewUnfollowersOnly = true;
    filterState.showNonFollowers = true;
    const newUnfBox = bodyEl.querySelector<HTMLInputElement>('#iu-filter-new-unfollowers');
    const nonFolBox = bodyEl.querySelector<HTMLInputElement>('#iu-filter-nonfollowers');
    if (newUnfBox) newUnfBox.checked = true;
    if (nonFolBox) nonFolBox.checked = true;
    updateUIList();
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
    isBulkRunning: () => bulk.isRunning,
    getState: () => ({
      filterState: { ...filterState },
      sortBy: currentSortBy,
      search: searchInput.value,
      selectedUserIds: new Set(selectedUserIds),
      scanDiff: activeDiff,
    }),
  };
}
