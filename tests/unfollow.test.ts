import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseJsonResponse } from '../src/api';
import { classifyUnfollow, readPageTokens, sessionChecksum, unfollowUser } from '../src/unfollow';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sessionChecksum', () => {
  it('is "2" followed by the sum of the char codes', () => {
    expect(sessionChecksum('')).toBe('20');
    expect(sessionChecksum('abc')).toBe(`2${97 + 98 + 99}`);
  });
});

describe('readPageTokens', () => {
  it('reads fb_dtsg and client revision from the module-registry markup', () => {
    const markup = 'var a = ["DTSGInitialData",[],{"token":"FBDTSG123"}]; var b = {"client_revision":424242};';
    expect(readPageTokens(markup)).toEqual({ fbDtsg: 'FBDTSG123', revision: '424242' });
  });

  it('falls back to the older dtsg token shape', () => {
    expect(readPageTokens('{"dtsg":{"token":"ABC"}}')).toEqual({ fbDtsg: 'ABC' });
  });

  it('returns null when the page carries no token', () => {
    expect(readPageTokens('<html><body>login</body></html>')).toBeNull();
  });
});

describe('classifyUnfollow', () => {
  it('confirms from the response friendship_status', () => {
    expect(classifyUnfollow(200, { status: 'ok', friendship_status: { following: false } })).toBe('unfollowed');
  });

  it('fails when Instagram still shows the account as followed', () => {
    expect(classifyUnfollow(200, { status: 'ok', friendship_status: { following: true } })).toBe('failed');
    expect(
      classifyUnfollow(200, { status: 'ok', friendship_status: { following: false, outgoing_request: true } })
    ).toBe('failed');
  });

  it('needs verification when the response carries no friendship status', () => {
    expect(classifyUnfollow(200, { status: 'ok' })).toBe('unconfirmed');
    // A status buried deeper is a different shape: verification decides, not a guess
    expect(classifyUnfollow(200, { status: 'ok', payload: { friendship_status: { following: false } } })).toBe(
      'unconfirmed'
    );
  });

  it('flags action-blocks: HTTP 429, spam flag, and feedback messages', () => {
    expect(classifyUnfollow(429, null)).toBe('blocked');
    expect(classifyUnfollow(200, { status: 'fail', spam: true })).toBe('blocked');
    expect(classifyUnfollow(400, { status: 'fail', message: 'feedback_required' })).toBe('blocked');
    expect(classifyUnfollow(400, { status: 'fail', message: 'checkpoint_required' })).toBe('blocked');
    expect(classifyUnfollow(400, { status: 'fail', errors: ['rate limit exceeded'] })).toBe('blocked');
  });

  it('fails on plain errors and HTML answers', () => {
    expect(classifyUnfollow(400, { status: 'fail', message: 'something else' })).toBe('failed');
    expect(classifyUnfollow(500, null)).toBe('failed');
    expect(classifyUnfollow(200, null)).toBe('failed');
  });
});

describe('parseJsonResponse', () => {
  it('strips the for (;;) anti-hijack prefix', async () => {
    const res = new Response('for (;;);{"status":"ok"}');
    await expect(parseJsonResponse(res, 'test')).resolves.toEqual({ status: 'ok' });
  });

  it('passes plain JSON through', async () => {
    const res = new Response('{"status":"ok"}');
    await expect(parseJsonResponse(res, 'test')).resolves.toEqual({ status: 'ok' });
  });

  it('rejects HTML answers with a clear error', async () => {
    const res = new Response('<html><body>login</body></html>');
    await expect(parseJsonResponse(res, 'test')).rejects.toThrow(/HTML page/);
  });
});

describe('unfollowUser', () => {
  // What a real instagram.com page carries for the destroy request's form body
  const stubPage = () => {
    vi.stubGlobal('document', {
      cookie: 'csrftoken=csrf-123; ds_user_id=42',
      documentElement: {
        innerHTML: 'var a = ["DTSGInitialData",[],{"token":"FBDTSG"}]; var b = {"client_revision":424242};',
      },
    });
    // The expected "not confirmed" warnings would only add noise here
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  };

  // Runs first: a successful token lookup is cached module-wide, so this must be
  // the test that sees the page before any lookup succeeds.
  it('refuses to proceed without a session token instead of guessing', async () => {
    vi.stubGlobal('document', { cookie: 'csrftoken=csrf-123', documentElement: { innerHTML: 'no tokens here' } });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    // The homepage fallback fetch fails, so no token can be found anywhere
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 200 }))
    );

    const result = await unfollowUser({ id: '7', username: 'jane' });

    expect(result).toEqual({
      ok: false,
      status: 0,
      blocked: false,
      detail: 'could not find the fb_dtsg session token on the page',
    });
  });

  it('sends the destroy request with session tokens and trusts a confirmed response', async () => {
    stubPage();
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response('for (;;);{"status":"ok","friendship_status":{"following":false}}', { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await unfollowUser({ id: '7', username: 'jane' });

    expect(result).toEqual({ ok: true, status: 200, blocked: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://www.instagram.com/api/v1/friendships/destroy/7/');
    expect(init?.method).toBe('POST');
    const body = new URLSearchParams(String(init?.body));
    expect(body.get('fb_dtsg')).toBe('FBDTSG');
    expect(body.get('user_id')).toBe('7');
    const sum = [...'FBDTSG'].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    expect(body.get('jazoest')).toBe(`2${sum}`);
    const headers = init?.headers as Record<string, string>;
    expect(headers['x-csrftoken']).toBe('csrf-123');
    expect(headers['x-asbd-id']).toBe('359341');
    expect(headers['x-instagram-ajax']).toBe('424242');
    expect(headers['x-ig-www-claim']).toBe('0');
  });

  it('verifies with a following-list search when the response carries no friendship status', async () => {
    stubPage();
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/destroy/')
        ? new Response('{"status":"ok"}', { status: 200 })
        : // The account no longer appears in the following-list search
          new Response('{"status":"ok","users":[]}', { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await unfollowUser({ id: '7', username: 'jane' });

    expect(result).toEqual({ ok: true, status: 200, blocked: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [searchUrl] = fetchMock.mock.calls[1];
    expect(searchUrl).toContain('friendships/42/following/');
    expect(searchUrl).toContain('query=jane');
  });

  it('fails when the account is still in the following list after the unfollow', async () => {
    stubPage();
    const fetchMock = vi.fn(async (url: string) =>
      url.includes('/destroy/')
        ? new Response('{"status":"ok"}', { status: 200 })
        : new Response('{"status":"ok","users":[{"pk":7,"username":"jane"}]}', { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await unfollowUser({ id: '7', username: 'jane' });

    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(false);
    expect(result.detail).toContain('still in the following list');
  });

  it('marks an action-block response as blocked, not as a plain failure', async () => {
    stubPage();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"status":"fail","message":"feedback_required","spam":true}', { status: 400 }))
    );

    const result = await unfollowUser({ id: '7', username: 'jane' });

    expect(result.ok).toBe(false);
    expect(result.blocked).toBe(true);
    expect(result.status).toBe(400);
  });
});
