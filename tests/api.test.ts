import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchFollowings, getCookie, normalizeFriendshipUser, ScanBlockedError } from '../src/api';
import type { RawV1FriendshipUser } from '../src/types';

const raw = (overrides: Partial<RawV1FriendshipUser>): RawV1FriendshipUser => ({
  pk: '1',
  username: 'jane',
  full_name: 'Jane',
  profile_pic_url: 'https://cdn/a.jpg',
  is_private: false,
  is_verified: false,
  ...overrides,
});

describe('normalizeFriendshipUser', () => {
  it('keeps string IDs as they are', () => {
    expect(normalizeFriendshipUser(raw({ pk: '123' })).pk).toBe('123');
  });

  it('converts numeric IDs to strings', () => {
    expect(normalizeFriendshipUser(raw({ pk: 123 })).pk).toBe('123');
  });

  it('prefers pk_id when present', () => {
    expect(normalizeFriendshipUser(raw({ pk: 123, pk_id: '123' })).pk).toBe('123');
  });

  it('matches the same account across lists that use different ID types', () => {
    // If one list sent numbers and the other strings, every follower would look like a non-follower
    const followerIds = new Set([normalizeFriendshipUser(raw({ pk: 42 })).pk]);
    expect(followerIds.has(normalizeFriendshipUser(raw({ pk: '42' })).pk)).toBe(true);
  });

  it('keeps the other fields untouched', () => {
    const user = normalizeFriendshipUser(raw({ pk: 7, username: 'bob', is_verified: true }));
    expect(user).toMatchObject({ pk: '7', username: 'bob', is_verified: true, profile_pic_url: 'https://cdn/a.jpg' });
  });
});

describe('getCookie', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads and decodes a cookie value', () => {
    vi.stubGlobal('document', { cookie: 'csrftoken=abc%20123; ds_user_id=42' });
    expect(getCookie('csrftoken')).toBe('abc 123');
    expect(getCookie('ds_user_id')).toBe('42');
    expect(getCookie('missing')).toBeNull();
  });

  it('treats empty quoted cookie values as absent', () => {
    vi.stubGlobal('document', { cookie: 'ds_user_id=""; csrftoken=ok' });
    expect(getCookie('ds_user_id')).toBeNull();
  });

  it('returns the raw value when percent-decoding fails', () => {
    vi.stubGlobal('document', { cookie: 'bad=%E0%A4%A' });
    expect(getCookie('bad')).toBe('%E0%A4%A');
  });

  it('escapes regex metacharacters in cookie names', () => {
    vi.stubGlobal('document', { cookie: 'a.b=1; axb=2' });
    expect(getCookie('a.b')).toBe('1');
  });
});

describe('fetchFollowings', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const stubDocument = () => {
    vi.stubGlobal('document', { cookie: 'csrftoken=csrf-123; ds_user_id=42' });
    vi.spyOn(console, 'log').mockImplementation(() => {});
  };

  it('sends search_surface=follow_list_page on both following and followers requests', async () => {
    vi.useFakeTimers();
    stubDocument();
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        urls.push(url);
        return new Response(JSON.stringify({ status: 'ok', users: [] }), { status: 200 });
      })
    );

    const promise = fetchFollowings('42', () => {});
    await vi.runAllTimersAsync();
    await promise;

    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain('/following/');
    expect(urls[0]).toContain('order=date_followed_latest');
    expect(urls[0]).toContain('search_surface=follow_list_page');
    expect(urls[1]).toContain('/followers/');
    expect(urls[1]).toContain('search_surface=follow_list_page');
  });

  it('retries transient HTML responses mid-scan with backoff', async () => {
    vi.useFakeTimers();
    stubDocument();
    let calls = 0;
    const onRetry = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls++;
        if (calls === 2) return new Response('<!DOCTYPE html><html>busy</html>', { status: 200 });
        return new Response(JSON.stringify({ status: 'ok', users: [] }), { status: 200 });
      })
    );

    const promise = fetchFollowings('42', () => {}, onRetry);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.users).toEqual([]);
    expect(onRetry).toHaveBeenCalledOnce();
    expect(calls).toBe(3);
  });

  it('stops immediately with ScanBlockedError on redirected responses without retrying', async () => {
    stubDocument();
    const onRetry = vi.fn();
    const fetchMock = vi.fn(async () => {
      const res = new Response('<html>redirected</html>', { status: 200 });
      Object.defineProperty(res, 'redirected', { value: true });
      return res;
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchFollowings('42', () => {}, onRetry)).rejects.toBeInstanceOf(ScanBlockedError);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(onRetry).not.toHaveBeenCalled();
  });
});
