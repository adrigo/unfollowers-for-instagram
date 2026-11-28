import { t } from '../../../i18n';
import { estimateBulkUnfollowMs, formatCountdown, UNFOLLOW_BREAK_EVERY, UNFOLLOW_BREAK_MS } from '../../../pacing';
import {
  DAILY_UNFOLLOW_LIMIT,
  getBlockCooldown,
  getRecentUnfollowCount,
  getUnfollowHistory,
  recordBlockCooldown,
  recordUnfollow,
  recordUnfollowLog,
  setCachedFollowings,
} from '../../../storage';
import type { UserNode } from '../../../types';
import { unfollowUser } from '../../../unfollow';
import type { setupBulkBanner } from '../../components/bulk-banner';
import { showDialog } from '../../components/dialog';
import { updateStatsPanel } from '../../components/stats-panel';
import { setUnfollowButtonState } from '../../components/user-card';
import { html, type SafeHtml } from '../../html';
import { ICONS } from '../../icons';
import type { BulkUnfollowResult, createBulkUnfollow } from './bulk-unfollow';

export interface UnfollowFlowContext {
  bodyEl: HTMLElement;
  listEl: HTMLElement;
  dsUserId: string;
  bulk: ReturnType<typeof createBulkUnfollow>;
  banner: ReturnType<typeof setupBulkBanner>;
  bulkUnfollowBtn: HTMLButtonElement;
  getActiveUsers: () => UserNode[];
  applyUnfollow: (id: string) => void;
  setBulkInputsDisabled: (disabled: boolean) => void;
  showToast: (message: string) => void;
  refresh: () => void;
}

// Safety notices for single/bulk unfollow confirmation dialogs
export const buildUnfollowWarnings = (dsUserId: string, plannedCount: number): SafeHtml | null => {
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

// Confirm and unfollow a single account from its card button
export async function confirmSingleUnfollow(
  ctx: UnfollowFlowContext,
  user: UserNode,
  btn: HTMLButtonElement
): Promise<void> {
  const { bodyEl, listEl, dsUserId, bulk, getActiveUsers, applyUnfollow, showToast, refresh } = ctx;
  const guardNotice = buildUnfollowWarnings(dsUserId, 1);
  const confirmed = await showDialog(bodyEl, {
    title: t('dialog.unfollowSingleTitle', { username: user.username }),
    message: html`${t('dialog.unfollowSingleBody')}${guardNotice}`,
    confirmLabel: t('card.unfollow'),
    cancelLabel: t('app.cancel'),
    danger: true,
  });
  // A bulk run may have started, or the list re-rendered, while the dialog was open
  if (!confirmed || bulk.isRunning || !btn.isConnected) return;

  btn.disabled = true;
  setUnfollowButtonState(btn, 'pending');
  try {
    const res = await unfollowUser(user);
    if (res.ok) {
      setUnfollowButtonState(btn, 'done');
      recordUnfollow(dsUserId);
      recordUnfollowLog(dsUserId, user);
      applyUnfollow(user.id);
      setCachedFollowings(dsUserId, getActiveUsers());
      showToast(t('toast.unfollowed', { label: `@${user.username}` }));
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
}

// Confirm and run the sequential bulk unfollow loop with banner progress and exit protection
export async function confirmBulkUnfollow(ctx: UnfollowFlowContext, users: UserNode[]): Promise<void> {
  if (users.length === 0) return;

  const {
    bodyEl,
    listEl,
    dsUserId,
    bulk,
    banner,
    bulkUnfollowBtn,
    getActiveUsers,
    applyUnfollow,
    setBulkInputsDisabled,
    refresh,
  } = ctx;

  const minutes = Math.max(1, Math.round(estimateBulkUnfollowMs(users.length) / 60_000));
  const guardNotice = buildUnfollowWarnings(dsUserId, users.length);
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

  const findCardButton = (id: string) =>
    listEl.querySelector<HTMLButtonElement>(`.iu-unfollow-btn[data-id="${CSS.escape(id)}"]`);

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
          recordUnfollowLog(dsUserId, user);
          applyUnfollow(user.id);
        }
        if (cardBtn) setUnfollowButtonState(cardBtn, ok ? 'done' : 'failed');
        // Save progress in case the run is interrupted
        setCachedFollowings(dsUserId, getActiveUsers());
        updateStatsPanel(bodyEl, getActiveUsers());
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
        banner.setText(t('bulk.breakProgress', { countdown: formatCountdown(remainingMs), done, total: users.length }));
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
}
