import { type TranslationKey, t } from '../../i18n';
import type { UserFilterState } from '../../types';
import { html, query, type SafeHtml } from '../html';
import { ICONS } from '../icons';

const FILTERS: {
  key: keyof UserFilterState;
  id: string;
  icon: SafeHtml;
  labelKey: TranslationKey;
  titleKey?: TranslationKey;
}[] = [
  {
    key: 'showNewUnfollowersOnly',
    id: 'new-unfollowers',
    icon: ICONS.newUnfollower,
    labelKey: 'filter.newUnfollowersOnly',
  },
  { key: 'showNonFollowers', id: 'nonfollowers', icon: ICONS.nonFollower, labelKey: 'filter.nonFollowers' },
  { key: 'showFollowers', id: 'followers', icon: ICONS.followsYou, labelKey: 'filter.followers' },
  { key: 'showFans', id: 'fans', icon: ICONS.fan, labelKey: 'filter.fans', titleKey: 'hint.fans' },
  {
    key: 'showWhitelisted',
    id: 'whitelisted',
    icon: ICONS.whitelist,
    labelKey: 'filter.whitelisted',
    titleKey: 'hint.whitelist',
  },
  { key: 'showVerified', id: 'verified', icon: ICONS.verified, labelKey: 'filter.showVerified' },
  { key: 'showPrivate', id: 'private', icon: ICONS.private, labelKey: 'filter.showPrivate' },
];

export const filterPanelHtml = (state: UserFilterState): SafeHtml => html`
  <div class="iu-filter-list">
    ${FILTERS.map(
      (f) => html`
        <label class="iu-filter-label" ${f.titleKey && html`title="${t(f.titleKey)}"`}>
          <input type="checkbox" id="iu-filter-${f.id}" ${state[f.key] && 'checked'} />
          ${f.icon} ${t(f.labelKey)}
        </label>
      `
    )}
  </div>
`;

// Keep `state` in sync with the checkboxes. Returns them so the view can disable them.
export function setupFilterPanel(root: ParentNode, state: UserFilterState, onChange: () => void): HTMLInputElement[] {
  return FILTERS.map((f) => {
    const input = query<HTMLInputElement>(root, `#iu-filter-${f.id}`);
    input.addEventListener('change', () => {
      state[f.key] = input.checked;
      onChange();
    });
    return input;
  });
}
