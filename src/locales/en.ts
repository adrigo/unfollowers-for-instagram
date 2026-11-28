export const en = {
  // General & header
  'app.title': 'Unfollowers for Instagram',
  'app.wrongHost': 'This script must be executed on www.instagram.com!',
  'app.close': 'Close',
  'app.back': 'Back',
  'app.ok': 'OK',
  'app.cancel': 'Cancel',
  'app.language': 'Language',

  // Login required
  'login.title': 'Login Required',
  'login.text':
    'You are currently not logged into Instagram. Please log into your account on this tab first, then launch the scanner again.',
  'login.cta': 'Got It',

  // Cache prompt
  'cache.title': 'Found Cached Data',
  'cache.foundPrefix': 'A cached list of',
  'cache.usersCount': '{count} users',
  'cache.foundSuffix': 'was found (loaded {age}).',
  'cache.instructions':
    'Select {newScan} to check for recent changes, {useCache} to view the saved list, or {import} a JSON backup.',
  'cache.useCache': 'Use Cache',
  'cache.import': 'Import',
  'cache.newScan': 'New Scan',
  'cache.noteLabel': 'Note:',
  'cache.noteText': 'To detect new unfollowers, we will use the cache but we need to do a fresh scan.',

  // Cooldown prompt
  'cooldown.blockedTitle': 'Instagram recently restricted requests',
  'cooldown.recentTitle': 'You scanned recently',
  'cooldown.dailyTitle': 'Many scans today',
  'cooldown.blockedText':
    'Instagram recently blocked a {source} request on this account. Scanning again too soon can trigger an automated-behavior challenge or temporary restriction. We recommend waiting at least',
  'cooldown.recentTextStart': 'Your last scan started',
  'cooldown.recentTextEnd':
    'Scanning again this soon can get your account flagged for automated behavior by Instagram. We recommend waiting at least {hours} hour between scans.',
  'cooldown.dailyTextStart': "You've already scanned",
  'cooldown.dailyTimes': '{count} times',
  'cooldown.dailyTextMid': 'in the last 24 hours (last one',
  'cooldown.dailyTextEnd':
    '). Frequent scans can get your account flagged for automated behavior by Instagram. We recommend no more than {limit} scans a day, at least {hours} hour apart.',
  'cooldown.moreMinutes': '{count} more minute',
  'cooldown.moreMinutesPlural': '{count} more minutes',
  'cooldown.scanAnyway': 'Scan Anyway',
  'cooldown.source.scan': 'scan',
  'cooldown.source.unfollow': 'unfollow',

  // Scanning & errors
  'scan.title': 'Analyzing your account...',
  'scan.starting': 'Scanning following list...',
  'scan.following': 'Scanning following list',
  'scan.followers': 'Scanning followers list',
  'scan.accountsStatus': '{label}: {count} accounts...',
  'scan.rateLimit':
    'Instagram is limiting requests. Pausing {seconds}s before retrying (attempt {attempt} of {max})...',
  'scan.shortBreak': 'Taking a short {seconds}s break so the scan looks less automated...',
  'scan.headsUp': 'Heads up:',
  'scan.headsUpText':
    'Instagram may flag accounts that scan or unfollow too often as automated and show a warning or temporarily restrict them. Scan occasionally (no more than a few times a day) and unfollow in moderation. The scan paces itself and takes short breaks, so it can take a minute.',
  'scan.blockedTitle': 'Instagram is temporarily blocking scans',
  'scan.list.following': 'following',
  'scan.list.followers': 'followers',
  'scan.followersTruncated':
    'The followers list stopped early after {count} accounts. Some accounts marked as non-followers may actually follow you, so double-check before unfollowing.',
  'scan.followingTruncated':
    'The following list stopped early after {count} accounts. The list may be missing some accounts.',
  'scan.blockedMessage':
    'Instagram refused the {list} list request. This usually happens after several scans in a short time. Wait a few hours before scanning again.',
  'scan.blockedWithCache':
    'Instagram refused the {list} list request. This usually happens after several scans in a short time. Wait a few hours before scanning again. Your saved results are still available.',
  'scan.failedTitle': 'Scan Failed',
  'scan.failedDefault': 'An error occurred while loading followings from Instagram.',
  'scan.tryAgain': 'Try Again',

  // Import progress
  'import.title': 'Importing cached data...',
  'import.reading': 'Reading backup file...',
  'import.loading': 'Loading {count} users from cache...',
  'import.finalizing': 'Finalizing list view...',
  'import.failedTitle': 'Import Failed',
  'import.unknownError': 'Unknown error.',
  'import.readError': 'Unable to read the selected file.',

  // List view & sidebar
  'list.searchTitle': 'Search:',
  'list.searchPlaceholder': 'Username or name (/)',
  'list.unfollowCount': 'Unfollow ({count})',
  'list.filtersAndOptions': 'Filters & Options',
  'list.newScan': 'New Scan',
  'list.history': 'History',
  'list.import': 'Import',
  'list.export': 'Export',
  'list.sortByTitle': 'Sort By:',
  'list.filtersTitle': 'Filters:',
  'list.statsTitle': 'Statistics:',
  'list.warningLabel': 'Warning:',
  'list.selectAllVisible': 'Select All Visible',
  'list.loading': 'Loading list...',
  'list.showing': 'Showing {shown} of {total}',
  'list.showingWithFans': 'Showing {shown} of {total} ({following} following + {fans} fans)',
  'list.empty': 'No users match your criteria.',

  // Sort options
  'sort.recent': 'Recently Unfollowed',
  'sort.nameAsc': 'A-Z (Username)',
  'sort.nameDesc': 'Z-A (Username)',
  'sort.privateFirst': 'Private First',
  'sort.verifiedFirst': 'Verified First',

  // Filters & stats
  'filter.newUnfollowersOnly': 'New Unfollowers Only',
  'filter.newUnfollowers': 'New Unfollowers',
  'filter.nonFollowers': 'Non-followers',
  'filter.followers': 'Followers',
  'filter.fans': 'Fans',
  'filter.whitelisted': 'Whitelisted',
  'filter.showVerified': 'Show Verified',
  'filter.showPrivate': 'Show Private',
  'filter.verified': 'Verified',
  'filter.private': 'Private',
  'hint.fans': "Accounts that follow you but you don't follow back",
  'hint.whitelist': 'Protected accounts excluded from selection and unfollowing',

  // User card
  'card.selectUser': 'Select @{username}',
  'card.badgeVerified': 'Verified',
  'card.badgePrivate': 'Private Account',
  'card.badgeFan': "Fan: follows you, you don't follow back",
  'card.badgeFollowsYou': 'Follows you',
  'card.badgeNonFollower': 'Non-follower',
  'card.badgeNewUnfollower': 'New Unfollower',
  'card.badgeWhitelisted': 'Whitelisted (protected)',
  'card.notFollowing': 'Not following',
  'card.protected': 'Protected',
  'card.unfollow': 'Unfollow',
  'card.unfollowed': 'Unfollowed',
  'card.failed': 'Failed',
  'card.whitelistAddAria': 'Whitelist @{username}',
  'card.whitelistRemoveAria': 'Remove @{username} from whitelist',
  'card.whitelistAddTitle': 'Protect from unfollowing',
  'card.whitelistRemoveTitle': 'Remove from whitelist',

  // Toast
  'toast.accountFallback': 'Account',
  'toast.whitelisted': '{label} added to whitelist',
  'toast.unwhitelisted': '{label} removed from whitelist',
  'toast.unfollowed': '{label} unfollowed',

  // Bulk banner & dialogs
  'bulk.unfollowingInit': 'Unfollowing: 0/0',
  'bulk.unfollowingProgress': 'Unfollowing: {current} / {total} (@{username})',
  'bulk.breakProgress': 'Taking a break to avoid Instagram limits: {countdown} ({done} / {total} done)',
  'bulk.pause': 'Pause',
  'bulk.resume': 'Resume',
  'dialog.cooldownActive': 'Cooldown active:',
  'dialog.cooldownBody': 'Instagram recently restricted a {reason} request. We recommend waiting about',
  'dialog.cooldownEnd': 'before unfollowing.',
  'dialog.dailyLimitTitle': 'Daily limit heads up:',
  'dialog.dailyLimitBody': "You've unfollowed",
  'dialog.dailyLimitAccount': 'account',
  'dialog.dailyLimitAccounts': 'accounts',
  'dialog.dailyLimitMid': 'in the last 24 hours. Going above',
  'dialog.dailyLimitEnd': 'increases the risk of Instagram flagging your account.',
  'dialog.perDay': '{limit}/day',
  'dialog.unfollowSingleTitle': 'Unfollow @{username}?',
  'dialog.unfollowSingleBody': 'They will be removed from the accounts you follow.',
  'dialog.unfollowBulkTitle': 'Unfollow {count} selected account?',
  'dialog.unfollowBulkTitlePlural': 'Unfollow {count} selected accounts?',
  'dialog.unfollowBulkBodyStart':
    'To avoid Instagram flagging your account, they are unfollowed one by one with a few seconds between each and a {min}–{max} minute break every {every}. This will take about',
  'dialog.minute': '{count} minute',
  'dialog.minutes': '{count} minutes',
  'dialog.keepTabOpen': 'Keep this tab open.',
  'dialog.rateLimitTitle': 'Instagram rate limit reached',
  'dialog.rateLimitBody':
    'Instagram is limiting requests (HTTP 429). Wait a few minutes before trying to unfollow again.',
  'dialog.restrictTitle': 'Instagram is restricting unfollows',
  'dialog.restrictBody':
    'Instagram is temporarily blocking unfollow actions on this account (spam/feedback protection). Wait a few hours before trying again.',
  'dialog.unfollowFailedTitle': 'Unfollow failed',
  'dialog.unfollowFailedBody': 'Failed to unfollow @{username}. Try again later.',
  'dialog.bulkPausedTitle': 'Paused: Instagram rate limit',
  'dialog.bulkPausedBody':
    'Instagram is limiting requests (HTTP 429), so the bulk unfollow has been paused. Wait a few minutes, then press Resume to avoid account restrictions.',
  'dialog.bulkCompleteTitle': 'Bulk unfollow complete',
  'dialog.bulkCancelledTitle': 'Bulk unfollow cancelled',
  'dialog.bulkStoppedTitle': 'Bulk unfollow stopped',
  'dialog.bulkSucceeded': 'Successfully unfollowed:',
  'dialog.bulkFailed': 'Failed:',
  'dialog.bulkStoppedBody':
    'Instagram is temporarily restricting unfollows, so the run was stopped. Wait a few hours before continuing.',

  // Relative time
  'time.justNow': 'just now',
  'time.ago': '{age} ago',
  'time.and': 'and',
  'time.day': 'day',
  'time.days': 'days',
  'time.hour': 'hour',
  'time.hours': 'hours',
  'time.min': 'min',
  'time.mins': 'mins',
  'time.second': 'second',
  'time.seconds': 'seconds',

  // Unfollow history modal
  'history.title': 'Unfollow History',
  'history.count': '{count} saved',
  'history.empty': 'No unfollows recorded yet. Accounts you unfollow will appear here so you can easily revisit them.',
  'history.clear': 'Clear History',
  'history.cleared': 'Unfollow history cleared',

  // Scan diff banner
  'diff.sinceLastScan': 'Since last scan ({age}):',
  'diff.noChanges': 'No follower changes',
  'diff.newUnfollower': '{count} new unfollower',
  'diff.newUnfollowers': '{count} new unfollowers',
  'diff.newFollower': '+{count} new follower',
  'diff.newFollowers': '+{count} new followers',
  'diff.viewUnfollowers': 'View',
  'diff.dismiss': 'Dismiss',
} as const;

export type TranslationKey = keyof typeof en;
export type Dictionary = Record<TranslationKey, string>;
