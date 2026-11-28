import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyWhitelist,
  BLOCK_COOLDOWN_MS,
  clearUnfollowLog,
  computeScanDiff,
  DAILY_SCAN_LIMIT,
  formatCacheAge,
  getBlockCooldown,
  getCachedFollowings,
  getRecentUnfollowCount,
  getScanHistory,
  getScanWarning,
  getUnfollowHistory,
  getUnfollowLog,
  getWhitelist,
  mergeCacheWithFreshScan,
  recordBlockCooldown,
  recordScan,
  recordUnfollow,
  recordUnfollowLog,
  SCAN_COOLDOWN_MS,
  setCachedFollowings,
  setWhitelist,
  UNFOLLOW_LOG_LIMIT,
  validateAndParseCacheData,
} from '../src/storage';
import type { CacheData, UserNode } from '../src/types';

const user = (id: string, overrides: Partial<UserNode> = {}): UserNode => ({
  id,
  username: `user${id}`,
  fullName: '',
  profilePicUrl: '',
  isPrivate: false,
  isVerified: false,
  followsViewer: false,
  ...overrides,
});

const cache = (users: UserNode[]): CacheData => ({ timestamp: 0, users });

describe('mergeCacheWithFreshScan', () => {
  it('marks nobody as new on the first scan', () => {
    const merged = mergeCacheWithFreshScan([user('1'), user('2', { followsViewer: true })], null);
    expect(merged.map((u) => u.isNew)).toEqual([false, undefined]);
  });

  it('flags accounts that followed you before but not anymore', () => {
    const merged = mergeCacheWithFreshScan([user('1')], cache([user('1', { followsViewer: true })]));
    expect(merged[0].isNew).toBe(true);
  });

  it('does not flag accounts that already did not follow you', () => {
    const merged = mergeCacheWithFreshScan([user('1', { isNew: true })], cache([user('1')]));
    expect(merged[0].isNew).toBe(false);
  });

  it('does not flag accounts you started following since the last scan', () => {
    const merged = mergeCacheWithFreshScan([user('2')], cache([user('1', { followsViewer: true })]));
    expect(merged[0].isNew).toBe(false);
  });

  it('flags a previous fan you now follow who stopped following you', () => {
    const previousFan = user('1', { followsViewer: true, isFan: true });
    const merged = mergeCacheWithFreshScan([user('1')], cache([previousFan]));
    expect(merged[0].isNew).toBe(true);
  });

  it('leaves followers and fans untouched', () => {
    const follower = user('1', { followsViewer: true });
    const fan = user('2', { followsViewer: true, isFan: true });
    expect(mergeCacheWithFreshScan([follower, fan], cache([]))).toEqual([follower, fan]);
  });
});

describe('validateAndParseCacheData', () => {
  const valid = (users: unknown[]) => JSON.stringify({ timestamp: 123, users });

  it('accepts a valid export and normalizes optional fields', () => {
    const result = validateAndParseCacheData(valid([{ id: '42', username: 'jane.doe_1', isFan: true }]));
    expect(result.error).toBeUndefined();
    expect(result.data).toEqual({
      timestamp: 123,
      users: [
        {
          id: '42',
          username: 'jane.doe_1',
          fullName: '',
          profilePicUrl: '',
          isPrivate: false,
          isVerified: false,
          followsViewer: false,
          isNew: false,
          isFan: true,
          isWhitelisted: false,
        },
      ],
    });
  });

  it('preserves valid whitelistedIds and rejects invalid ones', () => {
    const withList = JSON.stringify({
      timestamp: 123,
      users: [{ id: '42', username: 'jane', isWhitelisted: true }],
      whitelistedIds: ['99'],
    });
    const parsed = validateAndParseCacheData(withList);
    expect(parsed.error).toBeUndefined();
    expect(parsed.data?.whitelistedIds).toEqual(['99', '42']);

    const bad = JSON.stringify({ timestamp: 123, users: [], whitelistedIds: ['not-numeric'] });
    expect(validateAndParseCacheData(bad).error).toBeDefined();
  });

  it.each([
    ['invalid JSON', '{not json'],
    ['an array', '[]'],
    ['a missing timestamp', JSON.stringify({ users: [] })],
    ['a non-array users field', JSON.stringify({ timestamp: 1, users: {} })],
    ['a user without id', valid([{ username: 'jane' }])],
  ])('rejects %s', (_label, input) => {
    expect(validateAndParseCacheData(input).error).toBeDefined();
  });

  it('rejects non-numeric IDs and invalid usernames that could inject markup', () => {
    expect(validateAndParseCacheData(valid([{ id: '1" onerror="x', username: 'jane' }])).error).toBeDefined();
    expect(validateAndParseCacheData(valid([{ id: '1', username: '<img src=x>' }])).error).toBeDefined();
  });

  it('drops avatar URLs that are not https', () => {
    for (const url of ['javascript:alert(1)', 'http://example.com/a.jpg', 'data:image/png;base64,AAAA']) {
      const result = validateAndParseCacheData(valid([{ id: '1', username: 'jane', profilePicUrl: url }]));
      expect(result.data?.users[0].profilePicUrl).toBe('');
    }
  });

  it('keeps https avatar URLs', () => {
    const url = 'https://scontent.cdninstagram.com/a.jpg';
    const result = validateAndParseCacheData(valid([{ id: '1', username: 'jane', profilePicUrl: url }]));
    expect(result.data?.users[0].profilePicUrl).toBe(url);
  });
});

describe('formatCacheAge', () => {
  const now = new Date('2026-01-01T12:00:00Z').getTime();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    [0, 'just now'],
    [-5000, 'just now'],
    [1000, '1 second ago'],
    [60_000, '1 min ago'],
    [2 * 3600_000, '2 hours ago'],
    [86_400_000 + 3600_000, '1 day and 1 hour ago'],
    [2 * 86_400_000 + 3 * 3600_000 + 5 * 60_000, '2 days, 3 hours and 5 mins ago'],
  ])('formats an age of %i ms as "%s"', (ageMs, expected) => {
    expect(formatCacheAge(now - ageMs)).toBe(expected);
  });
});

describe('setCachedFollowings / getCachedFollowings', () => {
  // Minimal in-memory localStorage with an optional size quota
  const stubStorage = (quota = Number.POSITIVE_INFINITY) => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (value.length > quota) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        store.set(key, value);
      },
    });
    return store;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('round-trips the cache per user', () => {
    stubStorage();
    const users = [user('1', { profilePicUrl: 'https://cdn/a.jpg' })];
    setCachedFollowings('me', users, 999);
    expect(getCachedFollowings('me')).toEqual({ timestamp: 999, users });
    expect(getCachedFollowings('someone-else')).toBeNull();
  });

  it('retries without avatar URLs when the quota is exceeded', () => {
    const users = [user('1', { profilePicUrl: `https://cdn/${'x'.repeat(500)}.jpg` })];
    stubStorage(300);
    setCachedFollowings('me', users, 1);
    expect(getCachedFollowings('me')?.users[0].profilePicUrl).toBe('');
  });

  it('gives up quietly when even the slim cache does not fit', () => {
    stubStorage(10);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => setCachedFollowings('me', [user('1')], 1)).not.toThrow();
    expect(getCachedFollowings('me')).toBeNull();
    expect(error).toHaveBeenCalled();
  });

  it('returns null for corrupted cache data', () => {
    const store = stubStorage();
    store.set('iu_cache_me', '{broken');
    expect(getCachedFollowings('me')).toBeNull();
  });

  it('returns null for valid JSON with an invalid cache shape', () => {
    const store = stubStorage();
    for (const payload of ['null', '[]', '{}', JSON.stringify({ timestamp: 1, users: 'not-an-array' })]) {
      store.set('iu_cache_me', payload);
      expect(getCachedFollowings('me')).toBeNull();
    }
  });
});

describe('scan warnings', () => {
  const now = 1_000_000_000_000;
  const HOUR = 3_600_000;

  it('allows a scan when there is no scan history', () => {
    expect(getScanWarning([], now)).toBeNull();
  });

  it('warns within the cooldown after the last scan', () => {
    expect(getScanWarning([now - 5 * 60_000], now)).toEqual({ reason: 'recent', lastScanTime: now - 5 * 60_000 });
    expect(getScanWarning([now - SCAN_COOLDOWN_MS + 1], now)?.reason).toBe('recent');
  });

  it('allows a scan once the cooldown has passed', () => {
    expect(getScanWarning([now - SCAN_COOLDOWN_MS], now)).toBeNull();
  });

  it('warns after the daily limit even outside the cooldown', () => {
    const history = Array.from({ length: DAILY_SCAN_LIMIT }, (_, i) => now - (i + 2) * HOUR);
    expect(getScanWarning(history, now)).toEqual({
      reason: 'daily',
      lastScanTime: now - 2 * HOUR,
      scansToday: DAILY_SCAN_LIMIT,
    });
  });

  it('prefers the daily warning when both apply', () => {
    const history = Array.from({ length: 10 }, (_, i) => now - (i + 1) * 60_000);
    expect(getScanWarning(history, now)).toMatchObject({ reason: 'daily', scansToday: 10 });
  });

  it('only counts scans from the last 24 hours', () => {
    const history = [now - 30 * HOUR, now - 26 * HOUR, now - 2 * HOUR];
    expect(getScanWarning(history, now)).toBeNull();
  });

  it('ignores scan times in the future (clock changes)', () => {
    expect(getScanWarning([now + 60_000], now)).toBeNull();
  });

  it('records scans per user and drops entries older than a day', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });
    try {
      expect(getScanHistory('me')).toEqual([]);
      recordScan('me', now - 30 * HOUR);
      recordScan('me', now);
      expect(getScanHistory('me')).toEqual([now]);
      expect(getScanHistory('someone-else')).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('treats corrupted history as empty', () => {
    const store = new Map([['iu_scan_history_me', '{broken']]);
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: () => {} });
    try {
      expect(getScanHistory('me')).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('prioritizes an active post-block cooldown over daily and recent scan warnings', () => {
    const cooldown = { until: now + 30 * 60_000, reason: 'scan' as const };
    const history = Array.from({ length: 10 }, (_, i) => now - (i + 1) * 60_000);
    expect(getScanWarning(history, now, cooldown)).toEqual({
      reason: 'blocked',
      until: cooldown.until,
      source: 'scan',
    });
    // Expired cooldown falls through to normal checks
    expect(getScanWarning([], now, { until: now - 1, reason: 'scan' })).toBeNull();
  });
});

describe('unfollow history and post-block cooldown', () => {
  const now = 1_000_000_000_000;
  const HOUR = 3_600_000;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tracks confirmed unfollows in the last 24 hours per user', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });

    recordUnfollow('me', now - 26 * HOUR);
    recordUnfollow('me', now - 2 * HOUR);
    recordUnfollow('me', now);
    expect(getUnfollowHistory('me')).toEqual([now - 2 * HOUR, now]);
    expect(getRecentUnfollowCount(getUnfollowHistory('me'), now)).toBe(2);
    expect(getRecentUnfollowCount([now + 1000, now - 30 * HOUR, now - HOUR], now)).toBe(1);
    expect(getUnfollowHistory('other')).toEqual([]);
  });

  it('persists a post-block cooldown and expires it automatically', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });

    recordBlockCooldown('me', 'unfollow', now);
    expect(getBlockCooldown('me', now + 60_000)).toEqual({
      until: now + BLOCK_COOLDOWN_MS,
      reason: 'unfollow',
    });
    expect(getBlockCooldown('me', now + BLOCK_COOLDOWN_MS)).toBeNull();
    expect(getBlockCooldown('other', now)).toBeNull();
  });

  it('returns null for corrupted block cooldown entries', () => {
    const store = new Map([['iu_block_cooldown_me', '{"until":"bad"}']]);
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: () => {} });
    expect(getBlockCooldown('me', now)).toBeNull();
  });
});

describe('whitelist storage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('round-trips deduplicated numeric whitelist IDs per user', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
    });

    setWhitelist('me', ['1', '2', '1', 'bad']);
    expect(getWhitelist('me')).toEqual(['1', '2']);
    expect(getWhitelist('other')).toEqual([]);
  });

  it('returns an empty list for corrupted whitelist storage', () => {
    const store = new Map([['iu_whitelist_me', '{broken']]);
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: () => {} });
    expect(getWhitelist('me')).toEqual([]);
  });

  it('hydrates isWhitelisted on followed accounts while leaving fans untouched', () => {
    const users = [user('1'), user('2', { isWhitelisted: true }), user('3', { isFan: true, followsViewer: true })];
    const hydrated = applyWhitelist(users, new Set(['1', '3']));
    expect(hydrated.map((u) => Boolean(u.isWhitelisted))).toEqual([true, false, false]);
  });
});

describe('unfollow log storage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const mockStorage = () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    return store;
  };

  it('records newest-first, deduplicates by id, and clears cleanly', () => {
    mockStorage();
    recordUnfollowLog('me', user('1', { username: 'alice', fullName: 'Alice' }), 1000);
    recordUnfollowLog('me', user('2', { username: 'bob', fullName: 'Bob' }), 2000);
    recordUnfollowLog('me', user('1', { username: 'alice', fullName: 'Alice A.' }), 3000);

    expect(getUnfollowLog('me')).toEqual([
      { id: '1', username: 'alice', fullName: 'Alice A.', timestamp: 3000 },
      { id: '2', username: 'bob', fullName: 'Bob', timestamp: 2000 },
    ]);
    expect(getUnfollowLog('other')).toEqual([]);

    clearUnfollowLog('me');
    expect(getUnfollowLog('me')).toEqual([]);
  });

  it('caps the log at UNFOLLOW_LOG_LIMIT entries', () => {
    mockStorage();
    for (let i = 1; i <= UNFOLLOW_LOG_LIMIT + 15; i++) {
      recordUnfollowLog('me', user(String(i)), i * 1000);
    }
    const entries = getUnfollowLog('me');
    expect(entries).toHaveLength(UNFOLLOW_LOG_LIMIT);
    expect(entries[0].id).toBe(String(UNFOLLOW_LOG_LIMIT + 15));
  });

  it('returns an empty list for corrupted log storage', () => {
    const store = mockStorage();
    store.set('iu_unfollow_log_me', '{broken');
    expect(getUnfollowLog('me')).toEqual([]);
  });
});

describe('computeScanDiff', () => {
  it('returns null when there is no previous cache', () => {
    expect(computeScanDiff([user('1', { followsViewer: true })], null)).toBeNull();
  });

  it('counts new unfollowers and new followers (both mutuals and fans)', () => {
    const prev: CacheData = {
      timestamp: 1_000_000,
      users: [
        user('1', { followsViewer: true }), // unfollowed us
        user('2', { followsViewer: false }), // stayed non-follower
        user('3', { followsViewer: false }), // started following us back
        user('4', { followsViewer: true }), // stayed follower
      ],
    };
    const merged = mergeCacheWithFreshScan(
      [
        user('1', { followsViewer: false }),
        user('2', { followsViewer: false }),
        user('3', { followsViewer: true }),
        user('4', { followsViewer: true }),
        user('5', { followsViewer: true, isFan: true }), // brand new fan
      ],
      prev
    );

    expect(computeScanDiff(merged, prev)).toEqual({
      newUnfollowers: 1,
      newFollowers: 2,
      previousTimestamp: 1_000_000,
    });
  });

  it('returns zeros when follower relationships did not change', () => {
    const prev: CacheData = {
      timestamp: 2_000_000,
      users: [user('1', { followsViewer: true }), user('2', { followsViewer: false })],
    };
    const merged = mergeCacheWithFreshScan(prev.users, prev);
    expect(computeScanDiff(merged, prev)).toEqual({
      newUnfollowers: 0,
      newFollowers: 0,
      previousTimestamp: 2_000_000,
    });
  });
});
