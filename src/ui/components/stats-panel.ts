import { countStats, type UserStats } from '../../filters';
import { type TranslationKey, t } from '../../i18n';
import type { UserNode } from '../../types';
import { html, query, type SafeHtml } from '../html';
import { ICONS } from '../icons';

// `id` is also the .iu-stat-val color modifier
const STATS: {
  key: keyof UserStats;
  id: string;
  icon: SafeHtml;
  labelKey: TranslationKey;
  titleKey?: TranslationKey;
}[] = [
  { key: 'newUnfollowers', id: 'new-unfollowers', icon: ICONS.newUnfollower, labelKey: 'filter.newUnfollowers' },
  { key: 'nonFollowers', id: 'non-followers', icon: ICONS.nonFollower, labelKey: 'filter.nonFollowers' },
  { key: 'followers', id: 'followers', icon: ICONS.followsYou, labelKey: 'filter.followers' },
  { key: 'fans', id: 'fans', icon: ICONS.fan, labelKey: 'filter.fans', titleKey: 'hint.fans' },
  {
    key: 'whitelisted',
    id: 'whitelisted',
    icon: ICONS.whitelist,
    labelKey: 'filter.whitelisted',
    titleKey: 'hint.whitelist',
  },
  { key: 'verified', id: 'verified', icon: ICONS.verified, labelKey: 'filter.verified' },
  { key: 'private', id: 'private', icon: ICONS.private, labelKey: 'filter.private' },
];

export const statsPanelHtml = (): SafeHtml => html`
  <div class="iu-stats-vertical">
    ${STATS.map(
      (s) => html`
        <div class="iu-stat-row" ${s.titleKey && html`title="${t(s.titleKey)}"`}>
          <span class="iu-stat-label">${s.icon} ${t(s.labelKey)}</span>
          <span id="iu-stat-${s.id}" class="iu-stat-val ${s.id}">0</span>
        </div>
      `
    )}
  </div>
`;

export function updateStatsPanel(root: ParentNode, users: UserNode[]) {
  const stats = countStats(users);
  for (const s of STATS) {
    query(root, `#iu-stat-${s.id}`).textContent = String(stats[s.key]);
  }
}
