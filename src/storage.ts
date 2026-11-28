import { t } from './i18n';
import type { CacheData, ScanDiff, UnfollowLogEntry, UserNode } from './types';

// Get cached followings list from LocalStorage
export const getCachedFollowings = (userId: string): CacheData | null => {
  try {
    const dataStr = localStorage.getItem(`iu_cache_${userId}`);
    if (!dataStr) return null;
    const parsed = JSON.parse(dataStr);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed) ||
      typeof parsed.timestamp !== 'number' ||
      !Number.isFinite(parsed.timestamp) ||
      !Array.isArray(parsed.users)
    ) {
      return null;
    }
    return parsed as CacheData;
  } catch {
    return null;
  }
};

// Save followings list to LocalStorage cache.
// Large accounts can exceed the ~5MB quota; profile picture URLs are the bulk of the
// payload and expire after a few days anyway, so retry without them before giving up.
export const setCachedFollowings = (userId: string, users: UserNode[], customTimestamp?: number): void => {
  const key = `iu_cache_${userId}`;
  const timestamp = customTimestamp ?? Date.now();
  try {
    localStorage.setItem(key, JSON.stringify({ timestamp, users } satisfies CacheData));
  } catch {
    try {
      const slimUsers = users.map((u) => ({ ...u, profilePicUrl: '' }));
      localStorage.setItem(key, JSON.stringify({ timestamp, users: slimUsers } satisfies CacheData));
    } catch (e) {
      console.error('Failed to save followings cache:', e);
    }
  }
};

// Validate and parse imported cache JSON file
export const validateAndParseCacheData = (jsonString: string): { data?: CacheData; error?: string } => {
  try {
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { error: 'Invalid format. File must contain a JSON object.' };
    }
    if (typeof parsed.timestamp !== 'number' || Number.isNaN(parsed.timestamp)) {
      return { error: 'Missing or invalid "timestamp" field. It must be a valid timestamp number.' };
    }
    if (!Array.isArray(parsed.users)) {
      return { error: 'Missing or invalid "users" field. It must be an array of users.' };
    }
    // Verify user array elements contain basic user properties and normalize fields
    const sanitizedUsers: UserNode[] = [];
    for (const u of parsed.users) {
      if (!u || typeof u !== 'object' || typeof u.id !== 'string' || typeof u.username !== 'string') {
        return { error: 'Invalid user objects in "users" array. Each user must have an "id" and "username".' };
      }
      // Imported files are untrusted: only accept values shaped like real Instagram data
      if (!/^\d+$/.test(u.id) || !/^[A-Za-z0-9._]{1,30}$/.test(u.username)) {
        return {
          error: `Invalid user entry "${String(u.username).slice(0, 30)}". User IDs must be numeric and usernames must be valid Instagram handles.`,
        };
      }
      sanitizedUsers.push({
        id: u.id,
        username: u.username,
        fullName: typeof u.fullName === 'string' ? u.fullName : '',
        profilePicUrl:
          typeof u.profilePicUrl === 'string' && u.profilePicUrl.startsWith('https://') ? u.profilePicUrl : '',
        isPrivate: Boolean(u.isPrivate),
        isVerified: Boolean(u.isVerified),
        followsViewer: Boolean(u.followsViewer),
        isNew: Boolean(u.isNew),
        isFan: Boolean(u.isFan),
        isWhitelisted: Boolean(u.isWhitelisted),
      });
    }

    let whitelistedIds: string[] | undefined;
    if (parsed.whitelistedIds !== undefined) {
      if (
        !Array.isArray(parsed.whitelistedIds) ||
        !parsed.whitelistedIds.every((id: unknown) => typeof id === 'string' && /^\d+$/.test(id))
      ) {
        return { error: 'Invalid "whitelistedIds" field. It must be an array of numeric user IDs.' };
      }
      whitelistedIds = parsed.whitelistedIds;
    }

    const combinedWhitelist = new Set<string>(whitelistedIds ?? []);
    for (const u of sanitizedUsers) {
      if (u.isWhitelisted && !u.isFan) combinedWhitelist.add(u.id);
    }

    const data: CacheData = {
      timestamp: parsed.timestamp,
      users: sanitizedUsers,
    };
    if (combinedWhitelist.size > 0) {
      data.whitelistedIds = [...combinedWhitelist];
    }

    return { data };
  } catch {
    return { error: 'Failed to parse JSON file. Ensure the file contains valid JSON.' };
  }
};

// Merge fresh scan results with previous cached entries to preserve unfollower metadata
export const mergeCacheWithFreshScan = (freshUsers: UserNode[], previousCache: CacheData | null): UserNode[] => {
  const previousMap = new Map<string, UserNode>();
  if (previousCache?.users) {
    for (const u of previousCache.users) {
      previousMap.set(u.id, u);
    }
  }

  return freshUsers.map((u) => {
    // If they follow us back, they don't have unfollower metadata
    if (u.followsViewer) return u;

    // Confirmed new unfollower only when they followed us in the previous scan
    const prevUser = previousMap.get(u.id);
    const isNew = Boolean(previousCache && prevUser?.followsViewer);
    return { ...u, isNew };
  });
};

// Summarize follower changes between the previous cached scan and the newly merged scan.
// Returns null on the first scan (no baseline to compare against).
export const computeScanDiff = (mergedUsers: UserNode[], previousCache: CacheData | null): ScanDiff | null => {
  if (!previousCache) return null;

  const prevFollowerIds = new Set<string>();
  for (const u of previousCache.users) {
    if (u.followsViewer) prevFollowerIds.add(u.id);
  }

  let newUnfollowers = 0;
  let newFollowers = 0;
  for (const u of mergedUsers) {
    if (u.isNew) newUnfollowers++;
    if (u.followsViewer && !prevFollowerIds.has(u.id)) newFollowers++;
  }

  return {
    newUnfollowers,
    newFollowers,
    previousTimestamp: previousCache.timestamp,
  };
};

// Format timestamp into humanized relative time string (e.g. "2 hours ago")
export const formatCacheAge = (timestamp: number): string => {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const totalSeconds = Math.floor(diffMs / 1000);

  if (totalSeconds < 1) {
    return t('time.justNow');
  }

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];

  if (days > 0) {
    parts.push(`${days} ${t(days === 1 ? 'time.day' : 'time.days')}`);
  }
  if (hours > 0) {
    parts.push(`${hours} ${t(hours === 1 ? 'time.hour' : 'time.hours')}`);
  }
  if (mins > 0) {
    parts.push(`${mins} ${t(mins === 1 ? 'time.min' : 'time.mins')}`);
  }
  if (seconds > 0) {
    parts.push(`${seconds} ${t(seconds === 1 ? 'time.second' : 'time.seconds')}`);
  }

  if (parts.length === 0) {
    return t('time.justNow');
  }

  const andWord = t('time.and');
  const ageText =
    parts.length === 1
      ? parts[0]
      : parts.length === 2
        ? `${parts[0]} ${andWord} ${parts[1]}`
        : `${parts.slice(0, -1).join(', ')} ${andWord} ${parts[parts.length - 1]}`;

  return t('time.ago', { age: ageText });
};

// Frequent scans are what get web sessions flagged by Instagram, so New Scan asks for
// confirmation within an hour of the last scan, or after several scans in one day.
export const SCAN_COOLDOWN_MS = 60 * 60 * 1000;
export const DAILY_SCAN_LIMIT = 3;
export const DAILY_UNFOLLOW_LIMIT = 20;
export const BLOCK_COOLDOWN_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface BlockCooldown {
  until: number;
  reason: 'scan' | 'unfollow';
}

export type ScanWarning =
  | { reason: 'blocked'; until: number; source: 'scan' | 'unfollow' }
  | { reason: 'recent'; lastScanTime: number }
  | { reason: 'daily'; lastScanTime: number; scansToday: number };

const readTimestamps = (key: string): number[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((t): t is number => typeof t === 'number' && t > 0) : [];
  } catch {
    return [];
  }
};

const appendTimestamp = (key: string, time: number): void => {
  try {
    const recent = readTimestamps(key).filter((t) => time - t < DAY_MS);
    localStorage.setItem(key, JSON.stringify([...recent, time]));
  } catch {
    // Non-critical: without it the warning just doesn't show
  }
};

// Start times of this user's scans in the last 24 hours. Kept apart from the cache
// timestamp, which also changes after every unfollow.
export const getScanHistory = (userId: string): number[] => readTimestamps(`iu_scan_history_${userId}`);

export const recordScan = (userId: string, time: number = Date.now()): void =>
  appendTimestamp(`iu_scan_history_${userId}`, time);

// Confirmed unfollow timestamps in the last 24 hours, used to warn before exceeding DAILY_UNFOLLOW_LIMIT
export const getUnfollowHistory = (userId: string): number[] => readTimestamps(`iu_unfollow_history_${userId}`);

export const recordUnfollow = (userId: string, time: number = Date.now()): void =>
  appendTimestamp(`iu_unfollow_history_${userId}`, time);

export const getRecentUnfollowCount = (history: number[], now: number = Date.now()): number =>
  history.filter((t) => now >= t && now - t < DAY_MS).length;

// Persisted cooldown after Instagram explicitly blocks a scan or unfollow action
export const getBlockCooldown = (userId: string, now: number = Date.now()): BlockCooldown | null => {
  try {
    const raw = localStorage.getItem(`iu_block_cooldown_${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.until !== 'number' ||
      !Number.isFinite(parsed.until) ||
      (parsed.reason !== 'scan' && parsed.reason !== 'unfollow')
    ) {
      return null;
    }
    return parsed.until > now ? (parsed as BlockCooldown) : null;
  } catch {
    return null;
  }
};

export const recordBlockCooldown = (userId: string, reason: 'scan' | 'unfollow', now: number = Date.now()): void => {
  try {
    const cooldown: BlockCooldown = { until: now + BLOCK_COOLDOWN_MS, reason };
    localStorage.setItem(`iu_block_cooldown_${userId}`, JSON.stringify(cooldown));
  } catch {
    // Non-critical
  }
};

// Why scanning now looks risky, or null if it's fine
export const getScanWarning = (
  history: number[],
  now: number = Date.now(),
  blockCooldown: BlockCooldown | null = null
): ScanWarning | null => {
  // An active post-block cooldown is the strongest signal to wait
  if (blockCooldown && blockCooldown.until > now) {
    return { reason: 'blocked', until: blockCooldown.until, source: blockCooldown.reason };
  }

  // Ignore times in the future (clock changes) and older than a day
  const today = history.filter((t) => now >= t && now - t < DAY_MS);
  if (today.length === 0) return null;

  // The daily limit is the more serious warning, so it wins over the cooldown
  const lastScanTime = Math.max(...today);
  if (today.length >= DAILY_SCAN_LIMIT) return { reason: 'daily', lastScanTime, scansToday: today.length };
  if (now - lastScanTime < SCAN_COOLDOWN_MS) return { reason: 'recent', lastScanTime };
  return null;
};

// Protected account IDs for this viewer, stored separately so fresh scans preserve them
export const getWhitelist = (userId: string): string[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(`iu_whitelist_${userId}`) ?? '[]');
    return Array.isArray(parsed)
      ? [...new Set(parsed.filter((id): id is string => typeof id === 'string' && /^\d+$/.test(id)))]
      : [];
  } catch {
    return [];
  }
};

export const setWhitelist = (userId: string, ids: Iterable<string>): void => {
  try {
    const clean = [...new Set([...ids].filter((id) => /^\d+$/.test(id)))];
    localStorage.setItem(`iu_whitelist_${userId}`, JSON.stringify(clean));
  } catch (e) {
    console.error('Failed to save whitelist:', e);
  }
};

// Hydrate `isWhitelisted` on a user list from the saved whitelist set (fans are never whitelisted)
export const applyWhitelist = (users: UserNode[], whitelistedIds: ReadonlySet<string>): UserNode[] =>
  users.map((u) => {
    const isWhitelisted = !u.isFan && whitelistedIds.has(u.id);
    return Boolean(u.isWhitelisted) === isWhitelisted ? u : { ...u, isWhitelisted };
  });

export const UNFOLLOW_LOG_LIMIT = 100;

// Local log of recently unfollowed accounts (newest first) so users can revisit profiles if needed
export const getUnfollowLog = (userId: string): UnfollowLogEntry[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(`iu_unfollow_log_${userId}`) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is UnfollowLogEntry =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof entry.id === 'string' &&
        typeof entry.username === 'string' &&
        typeof entry.fullName === 'string' &&
        typeof entry.timestamp === 'number' &&
        Number.isFinite(entry.timestamp) &&
        entry.timestamp > 0
    );
  } catch {
    return [];
  }
};

export const recordUnfollowLog = (
  userId: string,
  user: Pick<UserNode, 'id' | 'username' | 'fullName'>,
  time: number = Date.now()
): void => {
  try {
    const prev = getUnfollowLog(userId).filter((e) => e.id !== user.id);
    const next: UnfollowLogEntry[] = [
      { id: user.id, username: user.username, fullName: user.fullName, timestamp: time },
      ...prev,
    ].slice(0, UNFOLLOW_LOG_LIMIT);
    localStorage.setItem(`iu_unfollow_log_${userId}`, JSON.stringify(next));
  } catch {
    // Non-critical: skip if storage quota is full
  }
};

export const clearUnfollowLog = (userId: string): void => {
  try {
    localStorage.removeItem(`iu_unfollow_log_${userId}`);
  } catch {
    // Non-critical
  }
};
