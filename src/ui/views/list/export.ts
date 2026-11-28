import { getCachedFollowings } from '../../../storage';
import type { CacheData, UserNode } from '../../../types';

// Download the list in the same format as the LocalStorage cache, so it can be imported back
export function downloadCacheExport(dsUserId: string, users: UserNode[], whitelistedIds: string[] = []) {
  const cacheToExport: CacheData = {
    timestamp: getCachedFollowings(dsUserId)?.timestamp || Date.now(),
    users,
    ...(whitelistedIds.length > 0 ? { whitelistedIds } : {}),
  };
  const blob = new Blob([JSON.stringify(cacheToExport, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const downloadAnchor = document.createElement('a');
  downloadAnchor.href = url;
  downloadAnchor.download = `iu_cache_${dsUserId || 'export'}.json`;
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
