export interface UserNode {
  id: string;
  username: string;
  fullName: string;
  profilePicUrl: string;
  isPrivate: boolean;
  isVerified: boolean;
  followsViewer: boolean;
  isNew?: boolean;
  // Follows the viewer, but the viewer doesn't follow them back
  isFan?: boolean;
  // Protected from selection and unfollowing
  isWhitelisted?: boolean;
}

export interface CacheData {
  timestamp: number;
  users: UserNode[];
  // Protected account IDs persisted alongside exports for cross-device migration
  whitelistedIds?: string[];
}

export interface UnfollowLogEntry {
  id: string;
  username: string;
  fullName: string;
  timestamp: number;
}

export interface ScanDiff {
  newUnfollowers: number;
  newFollowers: number;
  previousTimestamp: number;
}

// Outcome of one unfollow request. `ok` is true only when the unfollow was actually
// confirmed: Instagram answers unknown routes with a bare 200 HTML page, so a 2xx
// alone proves nothing (see unfollow.ts — the response is checked, then verified).
export interface UnfollowResult {
  // True only when the unfollow was confirmed by the response or a follow-up search
  ok: boolean;
  // HTTP status; 0 when the request never completed (network error, missing session token)
  status: number;
  // Instagram answered with spam/feedback_required/checkpoint (or HTTP 429): stop for hours
  blocked: boolean;
  // Why it wasn't confirmed, for the console
  detail?: string;
}

// Instagram private REST API v1 — /api/v1/friendships/<userId>/following/
// User as returned by Instagram. The ID type isn't guaranteed: pk may arrive as a
// string or a number, and some responses also include a string pk_id.
export interface RawV1FriendshipUser {
  pk: string | number;
  pk_id?: string;
  username: string;
  full_name: string;
  profile_pic_url: string;
  is_private: boolean;
  is_verified: boolean;
}

// Same user after normalization, with pk always a string
export interface V1FriendshipUser {
  pk: string;
  username: string;
  full_name: string;
  profile_pic_url: string;
  is_private: boolean;
  is_verified: boolean;
}

export interface V1FriendshipsResponse {
  users: RawV1FriendshipUser[];
  next_max_id?: string;
  big_list?: boolean;
  status: string;
}

export type SortOption = 'unfollowed-recent' | 'name-asc' | 'name-desc' | 'private-first' | 'verified-first';

// `done` is true once the phase's list has been fully fetched
export type ScanProgressCallback = (scanned: number, phase: 'following' | 'followers', done: boolean) => void;

export type ScanRetryCallback = (waitMs: number, attempt: number, maxAttempts: number, reason: string) => void;

// Called before a deliberate longer pause between pages (see pacing.ts)
export type ScanBreakCallback = (waitMs: number) => void;

export interface ScanResult {
  users: UserNode[];
  // Set when a list stopped paginating before reaching its end
  warning?: string;
}

export interface UserFilterState {
  showNonFollowers: boolean;
  showFollowers: boolean;
  showFans: boolean;
  showWhitelisted: boolean;
  showNewUnfollowersOnly: boolean;
  showVerified: boolean;
  showPrivate: boolean;
}

declare global {
  var chrome:
    | {
        runtime?: {
          getManifest?: () => { version: string; [key: string]: unknown };
          [key: string]: unknown;
        };
        [key: string]: unknown;
      }
    | undefined;
}
