import {
  getCookie,
  getCsrfToken,
  instagramApiHeaders,
  normalizeFriendshipUser,
  parseJsonResponse,
  rememberWwwClaim,
} from './api';
import type { RawV1FriendshipUser, UnfollowResult } from './types';

// ---------------------------------------------------------------------------
// Unfollow: the way instagram.com's own Unfollow button does it — POST
// /api/v1/friendships/destroy/<id>/ with the same form body the web client sends —
// plus verification that the unfollow actually happened.
// ---------------------------------------------------------------------------

// fb_dtsg is the per-session token Instagram's own writes carry; client_revision
// drives the X-Instagram-AJAX header.
interface PageTokens {
  fbDtsg: string;
  revision?: string;
}

// Read the session tokens out of a copy of the page's markup. The two token shapes
// are what instagram.com's own scripts write, so the regexes must not drift.
// Exported for tests.
export const readPageTokens = (markup: string): PageTokens | null => {
  const fbDtsg =
    /"DTSGInitialData",\[\],\{"token":"([^"]+)"/.exec(markup)?.[1] ?? /"dtsg":\{"token":"([^"]+)"/.exec(markup)?.[1];
  if (!fbDtsg) return null;
  const tokens: PageTokens = { fbDtsg };
  const revision = /"client_revision":(\d+)/.exec(markup)?.[1];
  if (revision) tokens.revision = revision;
  return tokens;
};

// Look the tokens up: the module registry instagram.com's own scripts use when it
// is still around, then the inline page data, then a fresh copy of the page —
// the same cheap-local-source-first order getCsrfToken() reads cookies in.
const findPageTokens = async (): Promise<PageTokens | null> => {
  try {
    const win = window as unknown as {
      require?: (module: string) => { token?: string; client_revision?: number } | undefined;
    };
    if (typeof win.require === 'function') {
      const fbDtsg = win.require('DTSGInitialData')?.token;
      if (fbDtsg) {
        const revision = String(win.require('SiteData')?.client_revision ?? '') || undefined;
        return revision ? { fbDtsg, revision } : { fbDtsg };
      }
    }
  } catch {
    // Module registry unavailable; fall back to the HTML.
  }
  const fromPage = readPageTokens(document.documentElement.innerHTML);
  if (fromPage) return fromPage;
  try {
    const res = await fetch('https://www.instagram.com/', { credentials: 'same-origin' });
    return readPageTokens(await res.text());
  } catch {
    // Leave null; the caller reports that the unfollow cannot proceed.
  }
  return null;
};

// The lookup is remembered as a promise, so unfollows started together share one
// page read instead of racing to fetch the homepage. A failed lookup is forgotten
// again, so the next attempt reads the page afresh (it may have finished loading).
let pageTokens: Promise<PageTokens | null> | null = null;

const getPageTokens = (): Promise<PageTokens | null> => {
  pageTokens ??= findPageTokens().then((tokens) => {
    if (tokens === null) pageTokens = null;
    return tokens;
  });
  return pageTokens;
};

// Instagram's checksum of fb_dtsg: "2" followed by the sum of its char codes.
// (The form field itself keeps the name Instagram expects: `jazoest`.)
// Exported for tests.
export const sessionChecksum = (fbDtsg: string): string => {
  let sum = 0;
  for (let i = 0; i < fbDtsg.length; i++) {
    sum += fbDtsg.charCodeAt(i);
  }
  return `2${sum}`;
};

// The friendship_status of a destroy response, which Instagram sends at the top
// level. Anything nested deeper is a different shape (or an HTML page) and gets
// verified by the follow-up search instead of being guessed at.
const readFriendshipStatus = (
  data: Record<string, unknown>
): { following?: boolean; outgoing_request?: boolean } | undefined => {
  const status = data.friendship_status;
  return status !== null && typeof status === 'object'
    ? (status as { following?: boolean; outgoing_request?: boolean })
    : undefined;
};

// Instagram's action-block answers, in the shapes it sends them: HTTP 429, the
// explicit spam flag, or one of these markers anywhere in the error payload.
const BLOCKED_STATUS = 429;
const BLOCKED_MARKERS = ['feedback_required', 'checkpoint', 'action_blocked', 'try again later', 'rate limit'];

// The error-ish fields of a destroy response as one lowercased string
const errorText = (data: Record<string, unknown> | null): string =>
  JSON.stringify([data?.errors, data?.error, data?.message, data?.errorSummary]).toLowerCase();

// What one destroy response says about the unfollow: `unconfirmed` means Instagram
// answered ok but carried no friendship status, so the result still needs verifying.
// Exported for tests.
export type UnfollowOutcome = 'unfollowed' | 'failed' | 'blocked' | 'unconfirmed';

// Exported for tests.
export const classifyUnfollow = (status: number, data: Record<string, unknown> | null): UnfollowOutcome => {
  const text = errorText(data);
  // An action-block is what Instagram sends when it wants the account to stop
  if (status === BLOCKED_STATUS || data?.spam === true || BLOCKED_MARKERS.some((marker) => text.includes(marker))) {
    return 'blocked';
  }
  if (status < 200 || status >= 300 || data === null || data.errors || data.error || data.status !== 'ok') {
    return 'failed';
  }
  const friendship = readFriendshipStatus(data);
  // The account still shows as followed: the unfollow did not take (a "ghost unfollow")
  if (friendship && (friendship.following === true || friendship.outgoing_request === true)) return 'failed';
  if (friendship?.following === false) return 'unfollowed';
  return 'unconfirmed';
};

// Searches the viewer's own following list for one account the same way the followers
// search does. Returns null when the lookup itself failed, so callers treat
// "could not confirm" as a failure rather than a success.
const isStillFollowing = async (user: { id: string; username: string }): Promise<boolean | null> => {
  const viewerId = getCookie('ds_user_id');
  if (!viewerId) return null;
  const url = `https://www.instagram.com/api/v1/friendships/${viewerId}/following/?count=12&query=${encodeURIComponent(user.username)}&search_surface=follow_list_page`;
  try {
    const res = await fetch(url, { headers: instagramApiHeaders(), credentials: 'include' });
    rememberWwwClaim(res);
    if (!res.ok) return null;
    const data = await parseJsonResponse<{ users?: RawV1FriendshipUser[] }>(res, 'following search');
    const target = user.username.toLowerCase();
    return (data.users ?? []).some((raw) => {
      const found = normalizeFriendshipUser(raw);
      return found.pk === user.id || found.username.toLowerCase() === target;
    });
  } catch {
    return null;
  }
};

// Unfollow a specific user, verified. The CSRF token is read fresh on every call,
// since Instagram can rotate it mid-session. A bare 2xx proves nothing (Instagram
// answers unknown routes with a 200 HTML page), so the result is only ok once the
// response's friendship_status or a follow-up search confirms the follow is gone.
export const unfollowUser = async (user: { id: string; username: string }): Promise<UnfollowResult> => {
  const fail = (status: number, detail: string, blocked = false): UnfollowResult => {
    console.warn(`[Unfollowers] Unfollow of @${user.username} not confirmed: ${detail}`);
    return { ok: false, status, blocked, detail };
  };

  const tokens = await getPageTokens();
  if (!tokens) {
    return fail(0, 'could not find the fb_dtsg session token on the page');
  }

  const body = new URLSearchParams({
    container_module: 'profile',
    nav_chain: 'PolarisProfilePostsTabRoot:profilePage:1:via_cold_start',
    user_id: user.id,
    jazoest: sessionChecksum(tokens.fbDtsg),
    fb_dtsg: tokens.fbDtsg,
  });
  const extra: Record<string, string> = {
    'content-type': 'application/x-www-form-urlencoded',
    'x-csrftoken': getCsrfToken(),
  };
  if (tokens.revision) extra['x-instagram-ajax'] = tokens.revision;

  let response: Response;
  try {
    response = await fetch(`https://www.instagram.com/api/v1/friendships/destroy/${user.id}/`, {
      method: 'POST',
      headers: instagramApiHeaders(extra),
      body: body.toString(),
      credentials: 'include',
    });
  } catch {
    return fail(0, 'network error while contacting Instagram');
  }
  rememberWwwClaim(response);

  let data: Record<string, unknown> | null = null;
  try {
    data = await parseJsonResponse<Record<string, unknown>>(response, 'unfollow');
  } catch {
    // Not JSON (Instagram often answers with an HTML page); classified below
  }

  const describe = () =>
    data === null
      ? `HTTP ${response.status}${response.redirected ? ' (redirected)' : ''}, response was not JSON`
      : `HTTP ${response.status}: ${JSON.stringify(data).slice(0, 300)}`;

  const outcome = classifyUnfollow(response.status, data);
  if (outcome === 'unfollowed') return { ok: true, status: response.status, blocked: false };
  if (outcome === 'blocked') return fail(response.status, describe(), true);
  if (outcome === 'failed') return fail(response.status, describe());

  // Instagram answered ok but sent no friendship status: verify against the following list
  const stillFollowing = await isStillFollowing(user);
  if (stillFollowing === false) return { ok: true, status: response.status, blocked: false };
  return fail(
    response.status,
    stillFollowing === true
      ? `HTTP ${response.status}: account is still in the following list`
      : `HTTP ${response.status}: unfollow could not be confirmed`
  );
};
