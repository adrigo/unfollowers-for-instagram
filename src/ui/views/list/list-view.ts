import { filterUsers, sortUsers } from '../../../filters';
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

export interface ListActions {
  onScanFresh: () => void;
  onImport: () => void;
}

export function renderList(
  bodyEl: HTMLElement,
  initialUsers: UserNode[],
  dsUserId: string,
  actions: ListActions,
  notice?: string
): { cancelBulk: () => void } {
  let activeUsers = [...initialUsers];
  const filterState: UserFilterState = {
    showNonFollowers: true,
    showFollowers: false,
    showFans: false,
    showWhitelisted: false,
    showVerified: true,
    showPrivate: true,
    showNewUnfollowersOnly: false,
  };
  let currentSortBy: SortOption = 'unfollowed-recent';
  let isGridView = false;

  const bulk = createBulkUnfollow();
  const selectedUserIds = new Set<string>();

  setElementHTML(
    bodyEl,
    html`
    <div class="iu-layout-wrapper">
      ${BADGE_SPRITE}
      <div class="iu-sidebar">
        <!-- Full-Width Search Bar -->
        <div class="iu-sidebar-section iu-search-section">
          <div class="iu-sidebar-title">Search:</div>
          <input type="text" class="iu-search-input" id="iu-search" placeholder="Username or name..." />
        </div>

        <!-- Full-Width Unfollow Action Button -->
        <div class="iu-sidebar-section iu-unfollow-section">
          <button class="iu-btn-export" id="iu-bulk-unfollow-btn" disabled>Unfollow (0)</button>
        </div>

        <!-- Mobile Drawer Toggle Button (Visible on mobile screens) -->
        <button class="iu-btn-export iu-drawer-toggle-btn" id="iu-drawer-toggle" aria-expanded="false" aria-controls="iu-sidebar-drawer">
          <span>Filters & Options</span>
          <span class="iu-arrow" id="iu-drawer-arrow">▼</span>
        </button>

        <!-- Collapsible Drawer Container (Always visible on desktop, collapsed by default on mobile) -->
        <div class="iu-sidebar-drawer" id="iu-sidebar-drawer">
          <!-- Quick Controls (Grid View, New Scan, Import, Export) -->
          <div class="iu-sidebar-section iu-sidebar-actions">
            <div class="iu-btn-group">
              <button class="iu-btn-export" id="iu-layout-btn">Grid View</button>
              <button class="iu-btn-export" id="iu-sidebar-scan-btn">New Scan</button>
            </div>
            <div class="iu-btn-group">
              <button class="iu-btn-export" id="iu-import-btn">Import</button>
              <button class="iu-btn-export" id="iu-export-btn">Export</button>
            </div>
          </div>

          <div class="iu-sidebar-section">
            <div class="iu-sidebar-title">Sort By:</div>
            ${sortDropdownHtml(currentSortBy)}
          </div>

          <div class="iu-sidebar-section">
            <div class="iu-sidebar-title">Filters:</div>
            ${filterPanelHtml(filterState)}
          </div>

          <div class="iu-sidebar-section iu-stats-section">
            <div class="iu-sidebar-title">Statistics:</div>
            ${statsPanelHtml()}
          </div>
        </div>
      </div>

      <div class="iu-content-area">
        ${bulkBannerHtml()}

        ${notice && html`<div class="iu-scan-warning"><strong>Warning:</strong> ${notice}</div>`}

        <!-- Selection controller & counter -->
        <div class="iu-content-header">
          <label class="iu-filter-label">
            <input type="checkbox" id="iu-select-all" />
            <span class="iu-select-all-text">Select All Visible</span>
          </label>
          <span class="iu-count-text" id="iu-count-text">Loading list...</span>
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
    bulkUnfollowBtn.textContent = `Unfollow (${selectedUserIds.size})`;
  };

  const setBulkInputsDisabled = (disabled: boolean) => {
    for (const el of [selectAllCheck, searchInput, ...filterInputs, layoutBtn, importBtn, exportBtn]) {
      el.disabled = disabled;
    }
    sortDropdown.setDisabled(disabled);
  };

  // Fans and whitelisted accounts can't be unfollowed, so they're never selectable
  const getSelectableVisible = () => currentFilteredList.filter((u) => !u.isFan && !u.isWhitelisted);

  const syncSelectAllState = () => {
    const selectable = getSelectableVisible();
    selectAllCheck.checked = selectable.length > 0 && selectable.every((u) => selectedUserIds.has(u.id));
  };

  const updateUIList = () => {
    currentFilteredList = sortUsers(filterUsers(activeUsers, filterState, searchInput.value), currentSortBy);

    // Unselect accounts hidden by a sidebar filter, so bulk unfollow only acts on what the
    // filters show. Search is ignored here: it only hides cards while typing.
    const matchingFilters = new Set(filterUsers(activeUsers, filterState, '').map((u) => u.id));
    for (const id of selectedUserIds) {
      if (!matchingFilters.has(id)) selectedUserIds.delete(id);
    }
    updateBulkButton();

    // The list mixes accounts you follow with fans, so report both totals separately
    const fanCount = activeUsers.filter((u) => u.isFan).length;
    const followingCount = activeUsers.length - fanCount;
    countTextEl.textContent =
      `Showing ${currentFilteredList.length} of ${activeUsers.length}` +
      (fanCount > 0 ? ` (${followingCount} following + ${fanCount} fans)` : '');

    if (currentFilteredList.length === 0) {
      setElementHTML(
        listEl,
        html`
        <div class="iu-empty-list">
          No users match your criteria.
        </div>
      `
      );
      syncSelectAllState();
      return;
    }

    // Reuse card elements across renders; only new or changed users are built
    const cardEls = cards.getCards(currentFilteredList);
    const fragment = document.createDocumentFragment();
    currentFilteredList.forEach((user, i) => {
      syncCardState(cardEls[i], selectedUserIds.has(user.id), bulk.isRunning);
      fragment.append(cardEls[i]);
    });
    listEl.replaceChildren(fragment);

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
      warnings.push(
        html`<br><br><strong>Cooldown active:</strong> Instagram recently restricted a ${cooldown.reason} request. We recommend waiting about <strong>${mins} more minute${mins === 1 ? '' : 's'}</strong> before unfollowing.`
      );
    }
    const recent = getRecentUnfollowCount(getUnfollowHistory(dsUserId));
    if (recent >= DAILY_UNFOLLOW_LIMIT || recent + plannedCount > DAILY_UNFOLLOW_LIMIT) {
      warnings.push(
        html`<br><br><strong>Daily limit heads up:</strong> You've unfollowed <strong>${recent}</strong> account${recent === 1 ? '' : 's'} in the last 24 hours. Going above <strong>${DAILY_UNFOLLOW_LIMIT}/day</strong> increases the risk of Instagram flagging your account.`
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
            title: 'Instagram rate limit reached',
            message: 'Instagram is limiting requests (HTTP 429). Wait a few minutes before trying to unfollow again.',
          });
        } else if (res.blocked) {
          recordBlockCooldown(dsUserId, 'unfollow');
          showDialog(bodyEl, {
            icon: ICONS.warning,
            title: 'Instagram is restricting unfollows',
            message:
              'Instagram is temporarily blocking unfollow actions on this account (spam/feedback protection). Wait a few hours before trying again.',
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
          title: 'Unfollow failed',
          message: `Failed to unfollow @${user.username}. Try again later.`,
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
      activeUsers = activeUsers.map((u) => (u.id === id ? { ...u, isWhitelisted: willWhitelist } : u));
      cards.delete(id);
      setCachedFollowings(dsUserId, activeUsers);
      refresh();
      const label = user ? `@${user.username}` : 'Account';
      showToast(willWhitelist ? `${label} added to whitelist` : `${label} removed from whitelist`);
      return;
    }

    if (target.classList.contains('iu-unfollow-btn') && !bulk.isRunning) {
      const user = activeUsers.find((u) => u.id === target.getAttribute('data-id'));
      if (!user || user.isWhitelisted) return;
      const guardNotice = buildUnfollowWarnings(1);
      const confirmed = await showDialog(bodyEl, {
        title: `Unfollow @${user.username}?`,
        message: html`They will be removed from the accounts you follow.${guardNotice}`,
        confirmLabel: 'Unfollow',
        cancelLabel: 'Cancel',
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
      title: `Unfollow ${users.length} selected account${users.length === 1 ? '' : 's'}?`,
      message: html`
        To avoid Instagram flagging your account, they are unfollowed one by one with a few seconds between each
        and a ${Math.round(UNFOLLOW_BREAK_MS.min / 60_000)}–${Math.round(UNFOLLOW_BREAK_MS.max / 60_000)} minute break every ${UNFOLLOW_BREAK_EVERY}.
        This will take about <strong>${minutes} minute${minutes === 1 ? '' : 's'}</strong>. Keep this tab open.${guardNotice}
      `,
      confirmLabel: 'Unfollow',
      cancelLabel: 'Cancel',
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
          banner.setText(`Unfollowing: ${index + 1} / ${users.length} (@${user.username})`);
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
            title: 'Paused: Instagram rate limit',
            message:
              'Instagram is limiting requests (HTTP 429), so the bulk unfollow has been paused. Wait a few minutes, then press Resume to avoid account restrictions.',
          });
        },
        onBlocked: (user) => {
          recordBlockCooldown(dsUserId, 'unfollow');
          // The completion dialog reports the stop with the final counts
          console.warn(`[Unfollowers] Bulk unfollow stopped at @${user.username}: Instagram is restricting actions`);
        },
        onBreak: (remainingMs, done) => {
          banner.setText(
            `Taking a break to avoid Instagram limits: ${formatCountdown(remainingMs)} (${done} / ${users.length} done)`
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
    const counts = html`Successfully unfollowed: <strong>${result.successCount}</strong><br>Failed: <strong>${result.failCount}</strong>`;
    let title = 'Bulk unfollow complete';
    let message: SafeHtml = counts;
    if (result.cancelled) {
      title = 'Bulk unfollow cancelled';
    } else if (result.blocked) {
      title = 'Bulk unfollow stopped';
      message = html`${counts}<br><br>Instagram is temporarily restricting unfollows, so the run was stopped. Wait a few hours before continuing.`;
    }
    showDialog(bodyEl, { title, message });
  });

  layoutBtn.addEventListener('click', () => {
    isGridView = !isGridView;
    layoutBtn.textContent = isGridView ? 'List View' : 'Grid View';
    listEl.classList.toggle('grid-view', isGridView);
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

  return { cancelBulk: () => bulk.cancel() };
}
