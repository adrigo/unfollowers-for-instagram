# AGENTS.md

Guidance for AI agents (and new contributors) working on this repo.

## What this is

A browser extension + console script that scans Instagram follow relationships
and unfollows accounts, running entirely client-side in the user's own
instagram.com session. Not affiliated with Instagram or Meta.

## Commands

- `npm run format` — fix lint/format/import-order issues (Biome). Run this first.
- `npm run build` — the full gate: typecheck + lint + tests + bundle + version
  sync. Must pass before every commit.
- `npm test` / `npm run typecheck` / `npm run lint` — individual steps.
- `npm run dev` — unminified dev server on :3000.

## Hard rules

- **Never push.** Commit only; the user pushes explicitly.
- **The bundle is tracked.** `npm run build` regenerates
  `extension/index.min.js` (and `dist/`); commit the regenerated bundle with
  any source change or the extension ships stale code.
- **Commits:** Conventional Commits, lowercase subject, optional `(scope)`,
  short body wrapped at ~90 chars.
- **Tests stay green.** Update `tests/` alongside any behavior change; the
  suite runs inside `npm run build`.

## Instagram-dictated values — do not "clean these up"

These mimic instagram.com's own client and are facts of Meta's API, not style
choices. Changing them breaks the tool:

- Endpoint URLs (`/api/v1/friendships/...`) and header names
- Body fields `fb_dtsg`, `jazoest`, `container_module`, `nav_chain`
- The `www-claim-v2` sessionStorage key and `x-ig-www-claim` handling
- The `fb_dtsg`/`client_revision` token-extraction regexes in `src/unfollow.ts`
- The `x-ig-app-id` and `x-asbd-id` constants

## Code style

- TypeScript, vanilla DOM, no runtime dependencies; bundled with esbuild.
- Comments explain *why*, in a pragmatic voice; no restating the code.
- All markup goes through the auto-escaping `html` template in
  `src/ui/html.ts`. Never inject untrusted strings (profile data, imports)
  with `raw()` or `innerHTML`.
- Module layout: `src/api.ts` = scanning + shared request plumbing,
  `src/unfollow.ts` = the unfollow flow, `src/ui/` = overlay views.
- Constants for tunables live in `src/pacing.ts` (timings) and the top of
  each module (limits, markers).

## Attribution

This project adapts techniques from
[davidarroyo1234/InstagramUnfollowers](https://github.com/davidarroyo1234/InstagramUnfollowers)
(MIT). Its license text must stay in `THIRD-PARTY-NOTICES`, and the
Acknowledgements section in `README.md` must keep the credit. Do not remove
either.

`LICENSE` and `THIRD-PARTY-NOTICES` also exist as copies inside `extension/`
so both distributed packages carry them: `source-code.zip` picks them up from
`includePaths` in `scripts/create-source-zip.js`, and `extension.zip` zips the
`extension/` folder as-is. Keep all three locations in sync if the text ever
changes.
