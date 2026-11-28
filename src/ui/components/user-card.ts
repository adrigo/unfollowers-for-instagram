import { t } from '../../i18n';
import type { UserNode } from '../../types';
import { html, type SafeHtml } from '../html';
import { badge, ICONS } from '../icons';

// Static card markup; selection and disabled state are applied by syncCardState
export const userCardHtml = (user: UserNode): SafeHtml => {
  const { id, username } = user;
  const avatar = user.profilePicUrl
    ? html`<img class="iu-avatar" src="${user.profilePicUrl}" alt="${username}" loading="lazy" decoding="async" />`
    : html`<img class="iu-avatar iu-avatar-fallback" alt="" />`;

  return html`
  <div class="iu-user-card" id="card-${id}" data-whitelisted="${user.isWhitelisted ? 'true' : 'false'}">
    <div class="iu-user-info">
      ${
        user.isFan || user.isWhitelisted
          ? html`<span class="iu-checkbox-spacer"></span>`
          : html`<input type="checkbox" class="iu-user-checkbox" data-id="${id}" aria-label="${t('card.selectUser', { username })}" />`
      }
      ${avatar}
      <div class="iu-names">
        <div class="iu-username-wrapper">
          <a class="iu-username" href="https://www.instagram.com/${encodeURIComponent(username)}/" target="_blank" rel="noopener noreferrer">${username}</a>
          <div class="iu-card-badges">
            ${user.isVerified && badge('verified', t('card.badgeVerified'))}
            ${user.isPrivate && badge('private', t('card.badgePrivate'))}
            ${
              user.isFan
                ? badge('fan', t('card.badgeFan'))
                : user.followsViewer
                  ? badge('follows-you', t('card.badgeFollowsYou'))
                  : badge('non-follower', t('card.badgeNonFollower'))
            }
            ${user.isNew && badge('new-unfollower', t('card.badgeNewUnfollower'))}
            ${user.isWhitelisted && badge('whitelist', t('card.badgeWhitelisted'))}
          </div>
        </div>
        <span class="iu-fullname">${user.fullName}</span>
      </div>
    </div>
    ${
      user.isFan
        ? html`<span class="iu-fan-tag">${t('card.notFollowing')}</span>`
        : html`
          <div class="iu-card-actions">
            <button
              type="button"
              class="iu-whitelist-btn"
              data-id="${id}"
              data-whitelisted="${user.isWhitelisted ? 'true' : 'false'}"
              aria-label="${user.isWhitelisted ? t('card.whitelistRemoveAria', { username }) : t('card.whitelistAddAria', { username })}"
              title="${user.isWhitelisted ? t('card.whitelistRemoveTitle') : t('card.whitelistAddTitle')}"
            >
              ${ICONS.whitelist}
            </button>
            ${
              user.isWhitelisted
                ? html`<span class="iu-protected-tag">${t('card.protected')}</span>`
                : html`<button class="iu-unfollow-btn" data-id="${id}">${t('card.unfollow')}</button>`
            }
          </div>
        `
    }
  </div>
  `;
};

// Card elements by user ID, rebuilt only when the user object changes (e.g. becomes a fan)
export function createCardCache() {
  const cache = new Map<string, { user: UserNode; el: HTMLElement }>();

  // Build and cache cards for these users, parsing them in one batch
  const build = (users: UserNode[]) => {
    if (users.length === 0) return;
    const parsed = new DOMParser().parseFromString(html`${users.map(userCardHtml)}`.value, 'text/html');
    const cards = parsed.body.querySelectorAll<HTMLElement>(':scope > .iu-user-card');
    users.forEach((u, i) => {
      // Adopt into the page document now, so showing the card later doesn't pay for it
      cache.set(u.id, { user: u, el: document.adoptNode(cards[i]) });
    });
  };

  return {
    // Card elements for these users, in order; only new or changed users are built
    getCards(users: UserNode[]): HTMLElement[] {
      build(users.filter((u) => cache.get(u.id)?.user !== u));
      return users.map((u) => cache.get(u.id)!.el);
    },
    delete(id: string) {
      cache.delete(id);
    },
  };
}

type UnfollowButtonState = 'ready' | 'pending' | 'done' | 'failed';
const buttonLabel = (state: UnfollowButtonState): string => {
  switch (state) {
    case 'ready':
      return t('card.unfollow');
    case 'pending':
      return '...';
    case 'done':
      return t('card.unfollowed');
    case 'failed':
      return t('card.failed');
  }
};

// Label of a card's Unfollow button; data-state also styles it. Callers manage `disabled`.
export function setUnfollowButtonState(button: HTMLButtonElement, state: UnfollowButtonState) {
  button.textContent = buttonLabel(state);
  button.dataset.state = state;
}

// Apply state that changes without the user changing
export function syncCardState(card: HTMLElement, selected: boolean, disabled: boolean) {
  card.classList.toggle('selected', selected);
  const checkbox = card.querySelector<HTMLInputElement>('.iu-user-checkbox');
  if (checkbox) {
    checkbox.checked = selected;
    checkbox.disabled = disabled;
  }
  const button = card.querySelector<HTMLButtonElement>('.iu-unfollow-btn');
  if (button) {
    button.disabled = disabled;
    // A failed unfollow can be retried after the list refreshes
    if (button.dataset.state === 'failed') setUnfollowButtonState(button, 'ready');
  }
  const whitelistBtn = card.querySelector<HTMLButtonElement>('.iu-whitelist-btn');
  if (whitelistBtn) {
    whitelistBtn.disabled = disabled;
  }
}
