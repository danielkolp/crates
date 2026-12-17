import { normalizeDigQuery } from '../data/digChoices'
import { hasApiDataExpired } from '../utils/apiRetention'
import { getDigLanes, getLaneSearch } from '../data/digLanes'
// this file fetches YouTube results; default ordering is retained from the API.
// it only uses the youtube data api v3.

// these imports score tracks, filter noisy results, and read music/style metadata from track text.
import {
  getTrackFormatLabels,
  getTrackStyleLabels,
  isLikelyShort,
} from '../utils/filterTracks'

// these flags control local debug output and quota logging.
const DEV = import.meta.env.DEV
const QUOTA_DEBUG = DEV || import.meta.env.VITE_YOUTUBE_QUOTA_DEBUG === 'true'
const USE_RELAXED_DEV_SEARCH_LIMITS =
  DEV && import.meta.env.VITE_YOUTUBE_RELAXED_SEARCH_LIMITS === 'true'

// these caches keep repeated api calls cheap during a browser session.
const searchCache = new Map()
const searchResultCache = new Map()
const videoDetailsCache = new Map()
const videoBatchCache = new Map()
const requestInFlightCache = new Map()

// these youtube error reason codes mean the daily quota is gone.
const YOUTUBE_DAILY_QUOTA_REASONS = new Set([
  'quotaExceeded',
  'dailyLimitExceeded',
  'dailyLimitExceededUnreg',
])

// these values decide how much youtube data to request for each discovery pass.
const YOUTUBE_RESULTS_PER_QUERY = 40
const YOUTUBE_VIDEO_DETAILS_BATCH_SIZE = 50
const DEFAULT_NUMERIC_SEED = '10000000'
const DISCOVERY_YEAR_START = 2012
const DISCOVERY_YEAR_END = 2026

// these are approximate youtube api quota costs used for the local quota estimate.
const YOUTUBE_QUOTA_COSTS = {
  search: 100,
  videos: 1,
  channels: 1,
  playlistItems: 1,
}

// these client-side limits prevent normal users from burning through search.list quota.
const NORMAL_SEARCH_LIST_LIMITS = {
  perMinute: 2,
  perSession: 25,
  perDay: 50,
  minuteWindowMs: 60 * 1000,
}

// this relaxed profile is only active in dev when VITE_YOUTUBE_RELAXED_SEARCH_LIMITS=true.
const RELAXED_DEV_SEARCH_LIST_LIMITS = {
  perMinute: 12,
  perSession: 250,
  perDay: 500,
  minuteWindowMs: 60 * 1000,
}

const SEARCH_LIST_LIMITS = USE_RELAXED_DEV_SEARCH_LIMITS
  ? RELAXED_DEV_SEARCH_LIST_LIMITS
  : NORMAL_SEARCH_LIST_LIMITS

// these cache lifetimes balance freshness with quota savings.
const TRACK_RESULT_CACHE_TTL_MS = 30 * 60 * 1000
const SEARCH_RESULT_CACHE_TTL_MS = 6 * 60 * 60 * 1000
const VIDEO_DETAILS_CACHE_TTL_MS = 12 * 60 * 60 * 1000

// these field lists ask youtube for only the data this app actually needs.
const YOUTUBE_SEARCH_FIELDS =
  'etag,items(id/videoId,snippet(channelId,channelTitle,title,publishedAt))'
const YOUTUBE_VIDEOS_FIELDS =
  'etag,items(id,etag,snippet(publishedAt,channelId,channelTitle,title,description,tags,categoryId),statistics(viewCount,likeCount,commentCount),contentDetails(duration),status(madeForKids,embeddable))'
const QUOTA_USAGE_STORAGE_KEY = 'crateDigger.youtubeQuotaUsageEstimate'
const SEARCH_LIST_MINUTE_LIMIT_STORAGE_KEY = 'crateDigger.youtubeSearchListMinuteUsage'
const SEARCH_LIST_SESSION_ID_STORAGE_KEY = 'crateDigger.youtubeSearchListSessionId'
const SEARCH_LIST_SESSION_LIMIT_STORAGE_KEY = 'crateDigger.youtubeSearchListSessionUsage'
const SEARCH_LIST_SESSION_BACKUP_STORAGE_KEY = 'crateDigger.youtubeSearchListSessionUsageMirror'
const SEARCH_LIST_DAILY_LIMIT_STORAGE_KEY = 'crateDigger.youtubeSearchListDailyUsage'

// this descending year list is used to build seeded discovery windows.
const DISCOVERY_YEARS = Array.from(
  { length: DISCOVERY_YEAR_END - DISCOVERY_YEAR_START + 1 },
  (_, index) => String(DISCOVERY_YEAR_END - index),
)

// these are the broad default styles used when the user has not picked a style.
const DISCOVERY_STYLES = [
  'uk garage',
  '2 step garage',
  'speed garage',
  'deep house',
  'lo-fi house',
  'tech house',
  'dub techno',
  'breakbeat',
  'jungle',
  'electro',
  'minimal',
  'soulful house',
  'uk funky',
  'bassline',
  'downtempo',
  'ambient',
]

// these words push searches toward actual track uploads instead of general videos.
const TRACK_VERSION_TERMS = [
  'original mix',
  'extended mix',
  'dub mix',
  'club mix',
]

// these extra version words are mixed into some searches for variety.
const OCCASIONAL_TRACK_VERSION_TERMS = [
  'extended mix',
  'dub mix',
  'club mix',
]

// these terms make queries prefer direct track pages and official audio uploads.
const TRACK_FIRST_QUERY_FORMATS = [
  'official audio',
  'provided to youtube',
  'topic',
  'single',
  'track',
  'release',
  'original mix',
  'premiere',
  'white label',
  'vinyl rip',
  'b side',
]

// this is the full pool of format words used for seeded queries.
const DISCOVERY_FORMATS = [
  ...TRACK_FIRST_QUERY_FORMATS,
  ...OCCASIONAL_TRACK_VERSION_TERMS,
]

// these words bias discovery toward underground and independent music results.
const DISCOVERY_CONTEXTS = [
  'underground',
  'rare',
  'deep cut',
  'small label',
  'independent',
  'afterhours',
  'warehouse',
  'dubplate',
  '12 inch',
  'self released',
]

// these words add flavor and extra specificity to seeded youtube searches.

// these paired terms describe the intent of a search query.

// these special queries target youtube's official release metadata patterns.

// these groups map one selected style to several youtube-friendly search phrases.
const STYLE_VARIANT_GROUPS = [
  {
    aliases: ['uk garage', 'ukg', 'garage'],
    variants: [
      'uk garage',
      'ukg',
      '2 step garage',
      '2-step garage',
      'speed garage',
      'white label uk garage',
      'uk garage dub mix',
      'uk garage vinyl rip',
    ],
  },
  {
    aliases: ['house', 'deep house', 'tech house', 'soulful house'],
    variants: [
      'deep house',
      'underground house',
      'lo-fi house',
      'tech house',
      'soulful house',
      'house original mix',
      'house vinyl rip',
      'house dub mix',
    ],
  },
  {
    aliases: ['techno', 'dub techno', 'minimal'],
    variants: [
      'techno',
      'dub techno',
      'minimal techno',
      'detroit techno',
      'warehouse techno',
      'techno dub mix',
      'techno vinyl rip',
    ],
  },
  {
    aliases: ['breakbeat', 'breaks', 'jungle', 'drum & bass', 'drum and bass', 'dnb'],
    variants: [
      'breakbeat',
      'breaks',
      'jungle',
      'drum and bass',
      'dnb',
      'breaks dubplate',
      'jungle vinyl rip',
      'breakbeat white label',
    ],
  },
  {
    aliases: ['electro', 'ambient', 'downtempo'],
    variants: [
      'electro',
      'ambient',
      'downtempo',
      'electronica',
      'idm',
      'ambient dub',
      'electro vinyl rip',
    ],
  },
  {
    aliases: ['uk funky', 'bassline'],
    variants: [
      'uk funky',
      'bassline',
      'funky house',
      'uk funky white label',
      'bassline dub',
      'uk funky vinyl rip',
    ],
  },
]

// this is the flattened list of every style phrase the query builder can choose from.
const ALL_DISCOVERY_STYLE_VARIANTS = [
  ...new Set([
    ...DISCOVERY_STYLES,
    ...STYLE_VARIANT_GROUPS.flatMap((group) => group.variants),
  ]),
]

// these fallback searches are used when no specific query can be built.

// these words are appended to queries to keep results focused on music.

// these optional intent words are mixed into seeded queries for variety.

// these patterns reject videos that clearly are not music tracks.
const HARD_NON_MUSIC_PATTERNS = [
  { label: 'tutorial', pattern: /\btutorial\b|\bhow to\b|\blesson\b|\bwalkthrough\b/i },
  { label: 'production-tutorial', pattern: /\bableton\b|\bfl studio\b|\bmixing tutorial\b|\bmastering tutorial\b/i },
  { label: 'reaction', pattern: /\breaction\b|\breacts?\b|\bfirst time hearing\b/i },
  { label: 'review', pattern: /\breview\b|\bunboxing\b|\bgear review\b/i },
  { label: 'interview-podcast', pattern: /\binterview\b|\bpodcast\b/i },
  { label: 'explainer', pattern: /\bexplained\b|\bvideo essay\b|\bbehind the scenes\b/i },
  { label: 'vlog-prank', pattern: /\bvlog\b|\bprank\b/i },
  { label: 'game-content', pattern: /\bminecraft\b|\broblox\b|\bfortnite\b/i },
]

// these regexes catch long mixes, bad release contexts, release metadata, and track versions.
const HARD_LONG_FORM_TITLE_PATTERN =
  /\b(?:dj\s*set|live\s*set|radio\s*show|podcast|compilation|playlist|boiler\s*room|essential\s*mix|mixmag|hour\s*mix|full\s*mix)\b/i

const RELEASE_METADATA_BAD_CONTEXT_PATTERN =
  /\b(?:podcast|tutorial|how to|reaction|reacts?|playlist|compilation|gameplay|gaming|minecraft|roblox|fortnite|news|interview|vlog|prank|boiler\s*room|dj\s*set|live\s*set|radio\s*show|essential\s*mix|mixmag)\b/i

const RELEASE_METADATA_MARKER_PATTERN =
  /\b(?:provided to youtube by|auto-generated by youtube|released on:|composer:|producer:|arranger:|lyricist:|writer:|associated performer:|music publisher:|copyright|phonographic copyright|licensed to youtube by|distributed by|label:|record label)\b|[\u2117\u00a9]|\(p\)/i

const DATED_MIX_TITLE_PATTERN =
  /\bmix\s*(?:20\d{2})\b|\b(?:20\d{2})\s*mix\b/i

const LONG_FORM_DURATION_KEYWORD_PATTERN =
  /\b(?:mix|set|session|radio|show|compilation|playlist)\b/i

const TRACK_VERSION_TITLE_PATTERN = new RegExp(
  `\\b(?:${TRACK_VERSION_TERMS.map((term) => term.replace(/\s+/g, '\\s+')).join('|')})\\b`,
  'i',
)

// this stores the last search state so the app can show a useful status message.
let lastSearchStatus = {
  source: 'youtube',
  usedFallback: false,
  isQuotaExceeded: false,
  isRateLimited: false,
  message: 'Ready for live YouTube search.',
}

let searchListMinuteTimestamps = []
let searchListSessionId = ''
let searchListSessionCount = 0
let searchListDailyUsage = {
  date: getQuotaDateKey(),
  count: 0,
}

// this pauses async work for small delays such as empty api-key fallback behavior.
function wait(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

// this returns a random integer and uses crypto when the browser exposes it.
function getEntropyInt(maxExclusive) {
  const max = Math.max(Number(maxExclusive) || 1, 1)

  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const values = new Uint32Array(1)
    crypto.getRandomValues(values)
    return values[0] % max
  }

  const performanceNow =
    typeof performance !== 'undefined' && performance.now
      ? performance.now()
      : 0
  const fallback = Date.now() + Math.floor(performanceNow * 1000)
  return Math.abs(fallback) % max
}

// this creates a fresh numeric seed for repeatable discovery.
export function createNumericSeed() {
  const length = 8 + getEntropyInt(9)
  const digits = [String(1 + getEntropyInt(9))]

  for (let index = 1; index < length; index += 1) {
    digits.push(String(getEntropyInt(10)))
  }

  return digits.join('')
}

// this cleans any seed-like input into a stable numeric seed string.
export function normalizeNumericSeed(seed = DEFAULT_NUMERIC_SEED) {
  const rawValue =
    typeof seed === 'object' && seed
      ? seed.numericSeed || seed.id || seed.seed || ''
      : seed

  const digits = String(rawValue || '').replace(/\D/g, '')

  if (!digits) {
    return DEFAULT_NUMERIC_SEED
  }

  if (digits.length < 8) {
    return digits.padEnd(8, '0')
  }

  return digits.slice(0, 16)
}

// this turns a seed string into a deterministic integer hash.
function hashSeed(seed) {
  const value = String(seed || DEFAULT_NUMERIC_SEED)
  let hash = 2166136261

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }

  return hash >>> 0
}

// this returns a deterministic random number generator for a seed.
export function createSeededRandom(seed = DEFAULT_NUMERIC_SEED) {
  let state = hashSeed(seed) || 0x6d2b79f5

  return function seededRandom() {
    state += 0x6d2b79f5

    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

// this picks one item from an array using the seeded random generator.
export function seededPick(array = [], rng = createSeededRandom()) {
  if (!Array.isArray(array) || array.length === 0) {
    return undefined
  }

  const index = Math.floor(rng() * array.length)
  return array[Math.min(index, array.length - 1)]
}

// this shuffles an array without changing the original array.
export function seededShuffle(array = [], rng = createSeededRandom()) {
  const next = [...array]

  for (let index = next.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1))
    ;[next[index], next[swapIndex]] = [next[swapIndex], next[index]]
  }

  return next
}

// this reads the youtube api key from vite environment variables.
function getApiKey() {
  return import.meta.env.VITE_YOUTUBE_API_KEY || ''
}

// this safely returns local storage when the browser allows access.
function getSafeLocalStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage
    }
  } catch {
    // ignore storage access failures.
  }

  return null
}

// this safely returns session storage when the browser allows access.
function getSafeSessionStorage() {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage
    }
  } catch {
    // ignore storage access failures.
  }

  return null
}

// this returns today's date key for quota tracking.
function getQuotaDateKey() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')

  return `${now.getFullYear()}-${month}-${day}`
}

// this loads the saved quota estimate and resets it on a new day.
function readStoredQuotaUsage() {
  const today = getQuotaDateKey()
  const storage = getSafeLocalStorage()

  if (!storage) {
    return {
      date: today,
      dailyUnits: 0,
      sessionUnits: 0,
    }
  }

  try {
    const stored = JSON.parse(storage.getItem(QUOTA_USAGE_STORAGE_KEY) || '{}')

    return {
      date: today,
      dailyUnits: stored.date === today ? Number(stored.dailyUnits || 0) : 0,
      sessionUnits: 0,
    }
  } catch {
    return {
      date: today,
      dailyUnits: 0,
      sessionUnits: 0,
    }
  }
}

// this holds quota estimates for the current browser session.
let quotaUsage = readStoredQuotaUsage()

// this writes the quota estimate back to local storage.
function persistQuotaUsage() {
  const storage = getSafeLocalStorage()

  if (!storage) {
    return
  }

  try {
    storage.setItem(
      QUOTA_USAGE_STORAGE_KEY,
      JSON.stringify({
        date: quotaUsage.date,
        dailyUnits: quotaUsage.dailyUnits,
      }),
    )
  } catch {
    // ignore quota estimate persistence failures.
  }
}

function normalizeLimitCount(value) {
  const count = Number(value)

  if (!Number.isFinite(count) || count <= 0) {
    return 0
  }

  return Math.floor(count)
}

function pruneSearchListMinuteTimestamps(timestamps = [], now = Date.now()) {
  const oldestAllowedTimestamp = now - SEARCH_LIST_LIMITS.minuteWindowMs

  return timestamps
    .map((timestamp) => Number(timestamp))
    .filter((timestamp) =>
      Number.isFinite(timestamp) &&
      timestamp > oldestAllowedTimestamp &&
      timestamp <= now + SEARCH_LIST_LIMITS.minuteWindowMs
    )
    .sort((a, b) => a - b)
    .slice(-SEARCH_LIST_LIMITS.perMinute)
}

function readStoredSearchListMinuteTimestamps(now = Date.now()) {
  const storage = getSafeLocalStorage()

  if (!storage) {
    return null
  }

  try {
    const stored = JSON.parse(storage.getItem(SEARCH_LIST_MINUTE_LIMIT_STORAGE_KEY) || '[]')
    const timestamps = Array.isArray(stored) ? stored : stored.timestamps

    return pruneSearchListMinuteTimestamps(Array.isArray(timestamps) ? timestamps : [], now)
  } catch {
    return []
  }
}

function getSearchListMinuteTimestamps(now = Date.now()) {
  const storedTimestamps = readStoredSearchListMinuteTimestamps(now)

  searchListMinuteTimestamps = storedTimestamps === null
    ? pruneSearchListMinuteTimestamps(searchListMinuteTimestamps, now)
    : storedTimestamps

  return searchListMinuteTimestamps
}

function persistSearchListMinuteTimestamps(timestamps = []) {
  searchListMinuteTimestamps = pruneSearchListMinuteTimestamps(timestamps)

  const storage = getSafeLocalStorage()

  if (!storage) {
    return
  }

  try {
    storage.setItem(
      SEARCH_LIST_MINUTE_LIMIT_STORAGE_KEY,
      JSON.stringify({ timestamps: searchListMinuteTimestamps }),
    )
  } catch {
    // ignore rate limit persistence failures.
  }
}

function createSearchListSessionId() {
  const timestampPart = Date.now().toString(36)
  const entropyPart = getEntropyInt(0x7fffffff).toString(36)

  return `${timestampPart}-${entropyPart}`
}

function getSearchListSessionId() {
  if (searchListSessionId) {
    return searchListSessionId
  }

  const sessionStorage = getSafeSessionStorage()

  if (sessionStorage) {
    try {
      const storedSessionId = String(sessionStorage.getItem(SEARCH_LIST_SESSION_ID_STORAGE_KEY) || '').trim()

      if (storedSessionId) {
        searchListSessionId = storedSessionId
        return searchListSessionId
      }

      searchListSessionId = createSearchListSessionId()
      sessionStorage.setItem(SEARCH_LIST_SESSION_ID_STORAGE_KEY, searchListSessionId)
      return searchListSessionId
    } catch {
      // fall through to local storage fallback.
    }
  }

  const localStorage = getSafeLocalStorage()

  if (localStorage) {
    try {
      const storedSessionId = String(localStorage.getItem(SEARCH_LIST_SESSION_ID_STORAGE_KEY) || '').trim()

      if (storedSessionId) {
        searchListSessionId = storedSessionId
        return searchListSessionId
      }

      searchListSessionId = createSearchListSessionId()
      localStorage.setItem(SEARCH_LIST_SESSION_ID_STORAGE_KEY, searchListSessionId)
      return searchListSessionId
    } catch {
      // fall through to in-memory fallback.
    }
  }

  searchListSessionId = createSearchListSessionId()
  return searchListSessionId
}

function readStoredSearchListSessionBackupCount(sessionId = getSearchListSessionId()) {
  const storage = getSafeLocalStorage()

  if (!storage) {
    return null
  }

  try {
    const stored = JSON.parse(storage.getItem(SEARCH_LIST_SESSION_BACKUP_STORAGE_KEY) || '{}')

    if (stored.sessionId !== sessionId) {
      return 0
    }

    return normalizeLimitCount(stored.count)
  } catch {
    return 0
  }
}

function readStoredSearchListSessionCount() {
  const sessionId = getSearchListSessionId()
  const storage = getSafeSessionStorage()
  let sessionCount = null

  if (storage) {
    try {
      const stored = JSON.parse(storage.getItem(SEARCH_LIST_SESSION_LIMIT_STORAGE_KEY) || '0')

      sessionCount = normalizeLimitCount(typeof stored === 'number' ? stored : stored.count)
    } catch {
      sessionCount = 0
    }
  }

  const backupCount = readStoredSearchListSessionBackupCount(sessionId)

  if (sessionCount === null && backupCount === null) {
    return null
  }

  // Keep the higher value so a refresh or storage hiccup cannot roll the counter back.
  return Math.max(
    normalizeLimitCount(sessionCount),
    normalizeLimitCount(backupCount),
  )
}

function getSearchListSessionCount() {
  const storedCount = readStoredSearchListSessionCount()

  searchListSessionCount = storedCount === null
    ? normalizeLimitCount(searchListSessionCount)
    : storedCount

  return searchListSessionCount
}

function persistSearchListSessionCount(count) {
  searchListSessionCount = normalizeLimitCount(count)
  const sessionId = getSearchListSessionId()

  const sessionStorage = getSafeSessionStorage()

  if (sessionStorage) {
    try {
      sessionStorage.setItem(SEARCH_LIST_SESSION_ID_STORAGE_KEY, sessionId)
      sessionStorage.setItem(
        SEARCH_LIST_SESSION_LIMIT_STORAGE_KEY,
        JSON.stringify({ count: searchListSessionCount }),
      )
    } catch {
      // ignore rate limit persistence failures.
    }
  }

  const localStorage = getSafeLocalStorage()

  if (!localStorage) {
    return
  }

  // Mirror the session count in localStorage so a page refresh cannot bypass the session limit.
  try {
    localStorage.setItem(
      SEARCH_LIST_SESSION_BACKUP_STORAGE_KEY,
      JSON.stringify({
        sessionId,
        count: searchListSessionCount,
        updatedAt: Date.now(),
      }),
    )
  } catch {
    // ignore rate limit persistence failures.
  }
}

function readStoredSearchListDailyUsage() {
  const today = getQuotaDateKey()
  const storage = getSafeLocalStorage()

  if (!storage) {
    if (searchListDailyUsage.date !== today) {
      searchListDailyUsage = {
        date: today,
        count: 0,
      }
    }

    return null
  }

  try {
    const stored = JSON.parse(storage.getItem(SEARCH_LIST_DAILY_LIMIT_STORAGE_KEY) || '{}')

    return {
      date: today,
      count: stored.date === today ? normalizeLimitCount(stored.count) : 0,
    }
  } catch {
    return {
      date: today,
      count: 0,
    }
  }
}

function getSearchListDailyUsage() {
  const storedUsage = readStoredSearchListDailyUsage()
  const today = getQuotaDateKey()

  if (storedUsage === null) {
    if (searchListDailyUsage.date !== today) {
      searchListDailyUsage = {
        date: today,
        count: 0,
      }
    }

    return searchListDailyUsage
  }

  searchListDailyUsage = storedUsage
  return searchListDailyUsage
}

function persistSearchListDailyUsage(usage) {
  searchListDailyUsage = {
    date: usage?.date || getQuotaDateKey(),
    count: normalizeLimitCount(usage?.count),
  }

  const storage = getSafeLocalStorage()

  if (!storage) {
    return
  }

  try {
    storage.setItem(
      SEARCH_LIST_DAILY_LIMIT_STORAGE_KEY,
      JSON.stringify(searchListDailyUsage),
    )
  } catch {
    // ignore rate limit persistence failures.
  }
}

function getNextQuotaDateResetAt(nowMs = Date.now()) {
  const resetDate = new Date(nowMs)
  resetDate.setHours(24, 0, 0, 0)

  return resetDate.getTime()
}

function getSearchListRateLimitSnapshot(now = Date.now()) {
  const minuteTimestamps = getSearchListMinuteTimestamps(now)
  const sessionCount = getSearchListSessionCount()
  const dailyUsage = getSearchListDailyUsage()
  const baseState = {
    isLimited: false,
    reason: '',
    mode: USE_RELAXED_DEV_SEARCH_LIMITS ? 'relaxed-dev' : 'normal',
    limits: { ...SEARCH_LIST_LIMITS },
    limit: 0,
    used: 0,
    callsInWindow: minuteTimestamps.length,
    sessionUsed: sessionCount,
    dailyUsed: dailyUsage.count,
    remainingMs: 0,
    resetAt: 0,
    windowMs: SEARCH_LIST_LIMITS.minuteWindowMs,
    progress: 0,
    remainingSearches: {
      minute: Math.max(SEARCH_LIST_LIMITS.perMinute - minuteTimestamps.length, 0),
      session: Math.max(SEARCH_LIST_LIMITS.perSession - sessionCount, 0),
      day: Math.max(SEARCH_LIST_LIMITS.perDay - dailyUsage.count, 0),
    },
  }

  if (dailyUsage.count >= SEARCH_LIST_LIMITS.perDay) {
    const resetAt = getNextQuotaDateResetAt(now)

    return {
      ...baseState,
      isLimited: true,
      reason: 'day',
      limit: SEARCH_LIST_LIMITS.perDay,
      used: dailyUsage.count,
      remainingMs: Math.max(resetAt - now, 0),
      resetAt,
      progress: 1,
    }
  }

  if (sessionCount >= SEARCH_LIST_LIMITS.perSession) {
    return {
      ...baseState,
      isLimited: true,
      reason: 'session',
      limit: SEARCH_LIST_LIMITS.perSession,
      used: sessionCount,
      progress: 1,
    }
  }

  if (minuteTimestamps.length >= SEARCH_LIST_LIMITS.perMinute) {
    const resetAt = minuteTimestamps[0] + SEARCH_LIST_LIMITS.minuteWindowMs
    const remainingMs = Math.max(resetAt - now, 0)

    if (remainingMs > 0) {
      return {
        ...baseState,
        isLimited: true,
        reason: 'minute',
        limit: SEARCH_LIST_LIMITS.perMinute,
        used: minuteTimestamps.length,
        remainingMs,
        resetAt,
        progress: 1 - (remainingMs / SEARCH_LIST_LIMITS.minuteWindowMs),
      }
    }
  }

  return baseState
}

// this exposes the client-side search.list limiter state to the app chrome.
export function getSearchListRateLimitState() {
  return getSearchListRateLimitSnapshot()
}

function formatSearchListRateLimitDuration(ms = 0) {
  const totalSeconds = Math.max(Math.ceil(Number(ms || 0) / 1000), 0)

  if (totalSeconds < 60) {
    return `${totalSeconds} seconds`
  }

  const minutes = Math.ceil(totalSeconds / 60)

  if (minutes < 60) {
    return `${minutes} minutes`
  }

  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60

  return remainingMinutes > 0
    ? `${hours} hours ${remainingMinutes} minutes`
    : `${hours} hours`
}

function getSearchListRateLimitMessage(state) {
  if (state.reason === 'day') {
    return `Client daily search limit reached (${state.used}/${state.limit}). Search again in ${formatSearchListRateLimitDuration(state.remainingMs)}.`
  }

  if (state.reason === 'session') {
    return `Client session search limit reached (${state.used}/${state.limit}). Start a new browser session to search again.`
  }

  return `Client search rate limit reached. Search again in ${formatSearchListRateLimitDuration(state.remainingMs)}.`
}

function createSearchListRateLimitError(state) {
  const error = new Error(getSearchListRateLimitMessage(state))

  error.name = 'YouTubeSearchRateLimitError'
  error.isSearchRateLimited = true
  error.rateLimitReason = state.reason
  error.retryAfterMs = state.remainingMs
  error.rateLimitResetAt = state.resetAt
  error.rateLimit = state

  return error
}

function reserveSearchListRequest() {
  const now = Date.now()
  const state = getSearchListRateLimitSnapshot(now)

  if (state.isLimited) {
    throw createSearchListRateLimitError(state)
  }

  persistSearchListMinuteTimestamps([...getSearchListMinuteTimestamps(now), now])
  persistSearchListSessionCount(getSearchListSessionCount() + 1)

  const dailyUsage = getSearchListDailyUsage()

  persistSearchListDailyUsage({
    date: getQuotaDateKey(),
    count: dailyUsage.count + 1,
  })

  return getSearchListRateLimitSnapshot(now)
}

// this records estimated youtube quota use and logs it in debug mode.
function recordQuotaUsage({ endpoint, cost, requestKey, cacheStatus = 'network' }) {
  const estimatedCost = Number(cost || 0)

  if (estimatedCost <= 0) {
    return
  }

  const today = getQuotaDateKey()

  if (quotaUsage.date !== today) {
    quotaUsage = {
      date: today,
      dailyUnits: 0,
      sessionUnits: 0,
    }
  }

  quotaUsage.dailyUnits += estimatedCost
  quotaUsage.sessionUnits += estimatedCost
  persistQuotaUsage()

  if (!QUOTA_DEBUG) {
    return
  }

  const logPayload = {
    endpoint,
    estimatedCost,
    cacheStatus,
    sessionUnits: quotaUsage.sessionUnits,
    dailyUnits: quotaUsage.dailyUnits,
    requestKey,
  }

  if (estimatedCost >= YOUTUBE_QUOTA_COSTS.search) {
    console.warn('[CrateDigger][youtube][quota] expensive request', logPayload)
    return
  }

  console.info('[CrateDigger][youtube][quota] request', logPayload)
}

// this logs when a request was avoided by a cache hit.
function logQuotaCacheHit(label, key) {
  if (!QUOTA_DEBUG) {
    return
  }

  console.info('[CrateDigger][youtube][quota] cache hit', {
    label,
    key,
    estimatedCost: 0,
    sessionUnits: quotaUsage.sessionUnits,
    dailyUnits: quotaUsage.dailyUnits,
  })
}

// Hard retention is separate from how often an entry needs revalidation.
export function purgeExpiredApiData(now = Date.now()) {
  for (const cache of [searchCache, searchResultCache, videoDetailsCache, videoBatchCache]) {
    for (const [key, entry] of cache) {
      if (hasApiDataExpired(entry.cachedAt, now)) cache.delete(key)
    }
  }
}

export function clearCachedApiData() {
  for (const cache of [searchCache, searchResultCache, videoDetailsCache, videoBatchCache]) {
    cache.clear()
  }
}

function getStaleCacheEntry(cache, key) {
  const entry = cache.get(key)
  if (!entry) return null
  if (hasApiDataExpired(entry.cachedAt)) {
    cache.delete(key)
    return null
  }
  return entry
}

function getFreshCacheEntry(cache, key) {
  const entry = getStaleCacheEntry(cache, key)
  return entry && entry.expiresAt > Date.now() ? entry : null
}

// this stores data with an expiry time and optional etag.
function setCacheEntry(cache, key, data, ttlMs, etag = '') {
  const now = Date.now()

  cache.set(key, {
    data,
    etag,
    cachedAt: now,
    expiresAt: now + ttlMs,
  })
}

// this wraps a fetch with fresh cache, stale etag support, and in-flight request reuse.
async function getOrFetchCached(cache, key, ttlMs, fetcher, options = {}) {
  const label = options.label || 'youtube request'
  const freshEntry = getFreshCacheEntry(cache, key)

  if (freshEntry) {
    logQuotaCacheHit(label, key)
    return freshEntry.data
  }

  const inFlightKey = `${label}:${key}`

  if (requestInFlightCache.has(inFlightKey)) {
    logQuotaCacheHit(`${label} in-flight`, key)
    return requestInFlightCache.get(inFlightKey)
  }

  const staleEntry = getStaleCacheEntry(cache, key)
  const requestPromise = (async () => {
    const result = await fetcher(staleEntry)
    const data = result && Object.prototype.hasOwnProperty.call(result, 'data')
      ? result.data
      : result
    const etag = result?.etag || staleEntry?.etag || ''

    setCacheEntry(cache, key, data, ttlMs, etag)
    return data
  })()

  requestInFlightCache.set(inFlightKey, requestPromise)

  try {
    return await requestPromise
  } finally {
    requestInFlightCache.delete(inFlightKey)
  }
}

// this builds a safe request key for logs without exposing the api key.
function buildRequestLogKey(url) {
  try {
    const requestUrl = new URL(url)
    requestUrl.searchParams.delete('key')
    requestUrl.searchParams.sort()
    return `${requestUrl.pathname}?${requestUrl.searchParams.toString()}`
  } catch {
    return 'youtube-data-api'
  }
}

// this extracts a valid 11 character youtube video id from loose text.
function cleanYouTubeVideoId(value) {
  const match = String(value || '').match(/[a-zA-Z0-9_-]{11}/)
  return match?.[0] || ''
}

// this reads a video id from a raw id, app id, or youtube url.
function extractYouTubeVideoId(value) {
  const raw = String(value || '').trim().replace(/^yt-/, '')

  if (!raw) return ''
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw

  try {
    const url = new URL(raw)
    const videoParam = cleanYouTubeVideoId(url.searchParams.get('v'))

    if (videoParam) return videoParam

    const pathParts = url.pathname.split('/').filter(Boolean)

    if (url.hostname.includes('youtu.be')) {
      return cleanYouTubeVideoId(pathParts[0])
    }

    const idParentIndex = pathParts.findIndex((part) =>
      ['embed', 'live', 'shorts', 'v'].includes(part.toLowerCase()),
    )

    if (idParentIndex >= 0) {
      return cleanYouTubeVideoId(pathParts[idParentIndex + 1])
    }

    return cleanYouTubeVideoId(pathParts[pathParts.length - 1])
  } catch {
    const urlLikeMatch = raw.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([a-zA-Z0-9_-]{11})/)
    return urlLikeMatch?.[1] || ''
  }
}

// this updates the status object that the app reads after searches.
function setSearchStatus(source, usedFallback, message, details = {}) {
  lastSearchStatus = {
    source,
    usedFallback,
    isQuotaExceeded: false,
    isRateLimited: false,
    message,
    ...details,
  }
}

// this exposes the latest search status to the app.
export function getLastSearchStatus() {
  return lastSearchStatus
}

// this pulls youtube error reason codes out of an api error response.
function getYouTubeErrorReasons(data) {
  const reasons = Array.isArray(data?.error?.errors)
    ? data.error.errors.map((item) => item?.reason).filter(Boolean)
    : []

  if (data?.error?.status) {
    reasons.push(data.error.status)
  }

  return reasons
}

// this checks whether a youtube reason code means daily quota is exhausted.
function isYouTubeDailyQuotaReason(reason) {
  return YOUTUBE_DAILY_QUOTA_REASONS.has(String(reason || '').trim())
}

// this checks whether an error object represents daily youtube quota exhaustion.
export function isYouTubeDailyQuotaError(error) {
  if (error?.isDailyQuotaExceeded) {
    return true
  }

  return isYouTubeDailyQuotaReason(error?.quotaReason || error?.reason)
}

// this normalizes arrays before they become part of cache keys.
function normalizeCacheList(values = []) {
  return [...values].map((value) => String(value).toLowerCase()).sort()
}

// this makes text comparable by lowering case and removing punctuation noise.
function normalizeDiscoveryText(value = '') {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s&+-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// this removes empty and repeated discovery terms while preserving order.
function uniqueDiscoveryValues(values = []) {
  return [...new Set(values.map((value) => String(value || '').trim()).filter(Boolean))]
}

// this picks the active style from filters, falling back to genre.
function getSelectedDiscoveryStyle(filters = {}) {
  const selectedStyle =
    filters.style && filters.style !== 'all'
      ? filters.style
      : filters.genre && filters.genre !== 'all'
        ? filters.genre
        : ''

  return String(selectedStyle || '').trim()
}

// this finds known search variants for a selected style.
function getKnownStyleVariants(style) {
  const normalizedStyle = normalizeDiscoveryText(style)

  if (!normalizedStyle) {
    return []
  }

  const variantGroup = STYLE_VARIANT_GROUPS.find((group) =>
    group.aliases.some((alias) => normalizeDiscoveryText(alias) === normalizedStyle),
  )

  return variantGroup?.variants || []
}

// this builds the style phrase pool for the current filters.
function getStyleVariantPool(filters = {}) {
  const selectedStyle = getSelectedDiscoveryStyle(filters)

  if (!selectedStyle) {
    return ALL_DISCOVERY_STYLE_VARIANTS
  }

  const knownVariants = getKnownStyleVariants(selectedStyle)

  return uniqueDiscoveryValues([
    selectedStyle,
    ...knownVariants,
    `underground ${selectedStyle}`,
    `${selectedStyle} original mix`,
    `${selectedStyle} extended mix`,
    `${selectedStyle} dub mix`,
    `${selectedStyle} vinyl rip`,
    `${selectedStyle} white label`,
  ])
}

// this turns a seed year and span into youtube published-after and published-before dates.
function buildSeedUploadWindow(year, spanYears = 1) {
  const numericYear = Number(year)
  const numericSpan = Math.max(Number(spanYears) || 1, 1)

  if (!Number.isInteger(numericYear) || numericYear < DISCOVERY_YEAR_START) {
    return null
  }

  const startYear = Math.min(Math.max(numericYear, DISCOVERY_YEAR_START), DISCOVERY_YEAR_END)
  const endYear = Math.min(startYear + numericSpan, DISCOVERY_YEAR_END + 1)
  const after = Date.UTC(startYear, 0, 1)
  const before = Date.UTC(endYear, 0, 1)

  if (before <= after) {
    return null
  }

  return {
    after: new Date(after).toISOString(),
    before: new Date(before).toISOString(),
  }
}

// this turns a seed into the style, format, context, year, and upload window for discovery.
export function buildSeedProfile(seed = DEFAULT_NUMERIC_SEED, filters = {}) {
  const numericSeed = normalizeNumericSeed(seed)
  const rng = createSeededRandom(`${numericSeed}:profile`)
  const styleVariants = seededShuffle(getStyleVariantPool(filters), rng)
  const style = styleVariants[0] || seededPick(ALL_DISCOVERY_STYLE_VARIANTS, rng) || 'underground music'
  const format = seededPick(DISCOVERY_FORMATS, rng) || 'official audio'
  const context = seededPick(DISCOVERY_CONTEXTS, rng) || 'underground'
  const year = seededPick(DISCOVERY_YEARS, rng) || String(DISCOVERY_YEAR_END)
  const windowSpanYears = seededPick([1, 1, 1, 2, 2, 3], rng) || 1
  const uploadWindow = buildSeedUploadWindow(year, windowSpanYears)

  return {
    id: numericSeed,
    numericSeed,
    selectedGenre: getSelectedDiscoveryStyle(filters) || 'all',
    style,
    styleVariants,
    format,
    context,
    year,
    windowSpanYears,
    uploadWindow,
    queryPlan: [],
  }
}

// this creates the full seed profile and query plan used by the app.
export function createDiscoverySeed(seedOrFilters, maybeFilters = {}) {
  const firstArgLooksLikeFilters =
    seedOrFilters &&
    typeof seedOrFilters === 'object' &&
    !seedOrFilters.numericSeed &&
    !seedOrFilters.seed &&
    !seedOrFilters.id

  const filters = firstArgLooksLikeFilters ? seedOrFilters : maybeFilters
  const seed = firstArgLooksLikeFilters || seedOrFilters === undefined || seedOrFilters === null
    ? createNumericSeed()
    : seedOrFilters
  const seedProfile = buildSeedProfile(seed, filters)
  const queryPlan = buildSeededSearchQueries(filters.query, filters, seedProfile)

  return {
    ...seedProfile,
    queryPlan,
  }
}

// this gets the stable numeric part of a discovery seed for cache keys.
function getDiscoverySeedKey(discoverySeed) {
  return normalizeNumericSeed(discoverySeed)
}

// this reads which query-plan slot should be loaded next.
function getDiscoveryQueueIndex(filters = {}) {
  const index = Number(filters.discoveryQueueIndex ?? 0)

  if (!Number.isFinite(index) || index < 0) {
    return 0
  }

  return Math.floor(index)
}

// this builds the discovery seed object for a specific search query.

// this builds the cache key for a full search request.
function buildSearchKey(query, filters = {}) {
  return JSON.stringify({
    query: String(query || '').trim().toLowerCase(),
    // the discovery seed already controls refresh variety. excluding refreshkey
    // prevents repeated api work when the same seed, query, and filter set is retried.
    discoverySeed: getDiscoverySeedKey(filters.discoverySeed),
    discoveryQueueIndex: getDiscoveryQueueIndex(filters),
    youtubeResultsPerQuery: YOUTUBE_RESULTS_PER_QUERY,
    genre: filters.genre ?? 'all',
    style: filters.style ?? 'all',
    format: filters.format ?? 'all',
    vibe: filters.vibe ?? 'all',
    musicTracksOnly: Boolean(filters.musicTracksOnly),
    hideShorts: Boolean(filters.hideShorts),
    preferTopicChannels: Boolean(filters.preferTopicChannels),
    activeTags: normalizeCacheList(filters.activeTags || []),
    digDeeperTags: normalizeCacheList(filters.digDeeperTags || []),
  })
}

// this parses youtube iso duration strings into seconds and a display label.
function parseYouTubeDuration(duration = '') {
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i)

  if (!match) {
    return { seconds: 0, label: '0:00' }
  }

  const hours = Number(match[1] || 0)
  const minutes = Number(match[2] || 0)
  const seconds = Number(match[3] || 0)
  const totalSeconds = hours * 3600 + minutes * 60 + seconds
  const labelMinutes = Math.floor(totalSeconds / 60)
  const labelSeconds = totalSeconds % 60

  return {
    seconds: totalSeconds,
    label: `${labelMinutes}:${String(labelSeconds).padStart(2, '0')}`,
  }
}

// this makes deterministic fake waveform bars from a video id.
function buildWaveformSeed(youtubeVideoId) {
  const length = 24
  const seed = String(youtubeVideoId || 'seed')
  const values = []

  for (let index = 0; index < length; index += 1) {
    const charCode = seed.charCodeAt(index % seed.length) || 48
    const value = ((charCode + index * 17) % 70) / 100 + 0.25
    values.push(Number(Math.min(value, 0.92).toFixed(2)))
  }

  return values
}

// this counts hashtags in youtube title or description text.
function getTrackDurationSeconds(track) {
  const directDuration = Number(track?.durationSeconds)

  if (Number.isFinite(directDuration) && directDuration >= 0) {
    return directDuration
  }

  return parseYouTubeDuration(String(track?.duration || '')).seconds
}

// this checks if a long-looking title is still probably a single track.
function titleClearlyLooksLikeSingleTrack(title = '') {
  const normalizedTitle = String(title || '').trim()

  if (!normalizedTitle) {
    return false
  }

  if (HARD_LONG_FORM_TITLE_PATTERN.test(normalizedTitle) || DATED_MIX_TITLE_PATTERN.test(normalizedTitle)) {
    return false
  }

  if (TRACK_VERSION_TITLE_PATTERN.test(normalizedTitle)) {
    return true
  }

  return (
    /\S+\s[-\u2013\u2014]\s\S+/.test(normalizedTitle) &&
    !LONG_FORM_DURATION_KEYWORD_PATTERN.test(normalizedTitle)
  )
}

// this rejects long mixes and sets so the app favors individual tracks.
export function isLikelyLongFormMix(track) {
  const title = String(track?.title || '')
  const durationSeconds = getTrackDurationSeconds(track)

  if (HARD_LONG_FORM_TITLE_PATTERN.test(title) || DATED_MIX_TITLE_PATTERN.test(title)) {
    return true
  }

  if (durationSeconds > 20 * 60) {
    return !titleClearlyLooksLikeSingleTrack(title)
  }

  if (durationSeconds > 12 * 60 && LONG_FORM_DURATION_KEYWORD_PATTERN.test(title)) {
    return true
  }

  return false
}

// this chooses a small deterministic set of terms from a pool.
// this builds the list of youtube queries that one seed can load over time.
export function buildSeededSearchQueries(query = '', filters = {}, seedProfile = buildSeedProfile(filters.discoverySeed, filters)) {
  const style = getSelectedDiscoveryStyle(filters)
  const rng = createSeededRandom(`${seedProfile.numericSeed}:curated-lanes-v1`)
  const custom = normalizeDigQuery(query)
  const chosen = custom ? [custom, '', 'Search'] : seededShuffle(getDigLanes(style), rng)[0]
  const [label, search, era] = chosen
  return [{
    index: 0,
    label,
    style,
    format: filters.format && filters.format !== 'all' ? filters.format : '',
    context: label,
    accent: '',
    year: era,
    uploadWindow: null,
    searchQuery: getLaneSearch(search, { ...filters, query: custom, activeTags: custom && style ? [style, ...(filters.activeTags || [])] : filters.activeTags }),
  }]
}

// this returns the first hard reject pattern found in a video's text.
function findHardNonMusicPattern(title = '', description = '', channel = '') {
  const haystack = `${title} ${description} ${channel}`
  return HARD_NON_MUSIC_PATTERNS.find(({ pattern }) => pattern.test(haystack)) || null
}

// this increments a reject reason counter for debug summaries.
function incrementReason(map, reason) {
  map.set(reason, (map.get(reason) || 0) + 1)
}

// this removes youtube's topic suffix from auto-generated artist names.
function stripTopicSuffix(name = '') {
  const normalized = String(name || '').trim()

  if (!normalized) {
    return ''
  }

  const withoutTopicSuffix = normalized.replace(/\s*[-\u2013\u2014]\s*topic\s*$/i, '').trim()
  return withoutTopicSuffix || normalized
}

// this normalizes a tag before storing it on a track.
function normalizeTag(value) {
  return String(value ?? '').trim().toLowerCase()
}

// this combines the searchable text used to detect style names in metadata.
function getMetadataTextForStyle({ title = '', description = '', channelTitle = '', tags = [] } = {}) {
  return normalizeDiscoveryText(`${title} ${description} ${channelTitle} ${tags.join(' ')}`)
}

// this checks if a selected style or one of its aliases appears in video metadata.
function styleMatchesMetadata(style, metadataText) {
  const normalizedStyle = normalizeDiscoveryText(style)

  if (!normalizedStyle || !metadataText) {
    return false
  }

  const variants = uniqueDiscoveryValues([
    normalizedStyle,
    ...getKnownStyleVariants(normalizedStyle),
  ]).map(normalizeDiscoveryText)

  return variants.some((variant) => {
    if (!variant) {
      return false
    }

    const escapedVariant = variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
    return new RegExp(`(?:^|\\b)${escapedVariant}(?:\\b|$)`, 'i').test(metadataText)
  })
}

// this decides whether a track style came from metadata or only from the query that found it.
function getStyleAttribution({
  metadataStyles = [],
  metadataText = '',
  selectedStyle = '',
  queryPlanItem = {},
} = {}) {
  const queryStyle = String(queryPlanItem.style || selectedStyle || '').trim()
  const metadataStyle = metadataStyles.find(Boolean) || ''

  if (metadataStyle) {
    return {
      displayStyle: metadataStyle,
      styles: metadataStyles,
      discoveredViaStyle: queryStyle,
      styleConfidence: 'high',
      styleSource: 'metadata',
    }
  }

  if (queryStyle && styleMatchesMetadata(queryStyle, metadataText)) {
    return {
      displayStyle: queryStyle,
      styles: [queryStyle],
      discoveredViaStyle: queryStyle,
      styleConfidence: 'high',
      styleSource: 'metadata',
    }
  }

  if (queryStyle) {
    return {
      displayStyle: queryStyle,
      styles: [queryStyle],
      discoveredViaStyle: queryStyle,
      styleConfidence: 'weak',
      styleSource: 'query-context',
    }
  }

  return {
    displayStyle: '',
    styles: [],
    discoveredViaStyle: '',
    styleConfidence: 'unknown',
    styleSource: queryPlanItem.releasePattern ? 'release-pattern' : 'metadata',
  }
}

// this reads youtube metadata clues that make a video look like a real music release.
export function getReleaseMetadataSignals(track = {}) {
  const title = String(track?.title || '')
  const description = String(track?.description || '')
  const channel = String(track?.sourceChannelTitle || track?.channelTitle || track?.artist || '')
  const tags = Array.isArray(track?.youtubeTags)
    ? track.youtubeTags
    : Array.isArray(track?.rawTags)
      ? track.rawTags
      : Array.isArray(track?.tags)
        ? track.tags
        : []
  const tagCount = tags.length
  const durationSeconds = getTrackDurationSeconds(track)
  const categoryId = Number(track?.categoryId || 0)
  const fullText = `${title} ${description} ${channel}`
  const normalizedDescription = normalizeDiscoveryText(description)

  // these booleans represent youtube release metadata patterns that are hard to fake by accident.
  const topicChannel = /\s[-\u2013\u2014]\s*topic\s*$/i.test(channel)
  const providedToYouTube = /\bprovided to youtube by\b/i.test(description)
  const autoGenerated = /\bauto-generated by youtube\b/i.test(description)
  const releasedOn = /\breleased on:\b/i.test(description)
  const releaseMarker = RELEASE_METADATA_MARKER_PATTERN.test(description)
  const sparseCleanTags = tagCount >= 1 && tagCount <= 5 && tags.every((tag) => {
    const normalizedTag = normalizeDiscoveryText(tag)
    return normalizedTag && !RELEASE_METADATA_BAD_CONTEXT_PATTERN.test(normalizedTag)
  })
  const normalSingleDuration = durationSeconds >= 90 && durationSeconds <= 540
  const acceptableSingleDuration = durationSeconds >= 70 && durationSeconds <= 720
  const lowViews = Number(track?.views || 0) > 0 && Number(track.views) <= 25000
  const hardNonMusicPattern = findHardNonMusicPattern(title, description, channel)

  // this prevents non-music, shorts, and long mixes from getting release boosts.
  const badContext =
    Boolean(hardNonMusicPattern) ||
    RELEASE_METADATA_BAD_CONTEXT_PATTERN.test(fullText) ||
    isLikelyLongFormMix(track) ||
    isLikelyShort(track)
  const signals = []
  let score = 0

  // each signal adds a small amount of confidence that the upload is a clean release.
  if (topicChannel) {
    score += 1.3
    signals.push('topic-channel')
  }

  if (categoryId === 10) {
    score += 1.1
    signals.push('youtube-music-category')
  }

  if (providedToYouTube) {
    score += 1.4
    signals.push('provided-to-youtube-by')
  }

  if (autoGenerated) {
    score += 1
    signals.push('auto-generated-by-youtube')
  }

  if (releasedOn) {
    score += 0.9
    signals.push('released-on')
  }

  if (releaseMarker) {
    score += 0.8
    signals.push('release-rights-metadata')
  }

  if (sparseCleanTags) {
    score += 0.35
    signals.push('sparse-clean-tags')
  }

  if (normalSingleDuration) {
    score += 0.75
    signals.push('single-track-duration')
  } else if (acceptableSingleDuration) {
    score += 0.35
    signals.push('acceptable-track-duration')
  }

  if (lowViews) {
    score += 0.25
    signals.push('low-exposure')
  }

  if (badContext) {
    score -= 3.5
    signals.push(hardNonMusicPattern ? `blocked-${hardNonMusicPattern.label}` : 'blocked-non-release-context')
  }

  // strong metadata means youtube itself is describing this as a released music upload.
  const hasStrongReleaseMetadata =
    topicChannel ||
    categoryId === 10 ||
    providedToYouTube ||
    autoGenerated ||
    releasedOn ||
    releaseMarker ||
    normalizedDescription.includes('released on')

  return {
    score: Number(Math.max(0, score).toFixed(2)),
    isCleanAutoGeneratedRelease:
      !badContext &&
      acceptableSingleDuration &&
      hasStrongReleaseMetadata &&
      score >= 3.1,
    signals,
  }
}

// this turns one youtube api video object into the track shape used by the app.
function normalizeYouTubeVideo(video, filters = {}) {
  if (!video) {
    return null
  }

  const youtubeVideoId = video.id?.videoId || video.id || ''
  const snippet = video.snippet || {}
  const statistics = video.statistics || {}
  const contentDetails = video.contentDetails || {}
  const parsedDuration = parseYouTubeDuration(contentDetails.duration || 'PT0S')
  const sourceChannelTitle = snippet.channelTitle || 'Unknown Channel'
  const displayArtist = stripTopicSuffix(sourceChannelTitle) || sourceChannelTitle
  const queryPlanItem = filters.discoveryQueryPlanItem || {}
  const rawTags = Array.isArray(snippet.tags) ? snippet.tags : []

  // selected style and vibe are kept when the query context can help describe a sparse upload.
  const selectedStyle =
    filters.style && filters.style !== 'all'
      ? filters.style
      : filters.genre && filters.genre !== 'all'
        ? filters.genre
        : ''

  const vibe = filters.vibe && filters.vibe !== 'all' ? filters.vibe : ''

  // this is the base track before style labels, release signals, and normalized tags are attached.
  const normalizedTrack = {
    id: youtubeVideoId ? `yt-${youtubeVideoId}` : `yt-${snippet.channelId || snippet.title || 'unknown'}`,
    youtubeVideoId,
    title: snippet.title || 'Untitled Upload',
    description: snippet.description || '',
    artist: displayArtist,
    channelId: snippet.channelId || '',
    channelTitle: displayArtist,
    sourceChannelTitle,
    duration: parsedDuration.label,
    durationSeconds: parsedDuration.seconds,
    categoryId: Number(snippet.categoryId || 0),
    genre: '',
    vibe,
    tags: rawTags,
    youtubeTags: rawTags,
    views: Number(statistics.viewCount || 0),
    likes: Number(statistics.likeCount || 0),
    comments: Number(statistics.commentCount || 0),
    publishedAt: snippet.publishedAt || '',
    artworkUrl: youtubeVideoId ? `https://img.youtube.com/vi/${youtubeVideoId}/hqdefault.jpg` : '',
    thumbnailUrl: youtubeVideoId ? `https://img.youtube.com/vi/${youtubeVideoId}/hqdefault.jpg` : '',
    waveform: buildWaveformSeed(youtubeVideoId),
    canEmbed: video.status?.madeForKids === false && video.status?.embeddable === true,
    embedUrl: youtubeVideoId ? `https://www.youtube.com/embed/${youtubeVideoId}` : '',
  }

  // metadata labels are preferred over query labels when they are available.
  const metadataText = getMetadataTextForStyle({
    title: normalizedTrack.title,
    description: normalizedTrack.description,
    channelTitle: sourceChannelTitle,
    tags: rawTags,
  })
  const metadataStyles = getTrackStyleLabels({
    ...normalizedTrack,
    genre: '',
    style: '',
    styles: [],
    tags: rawTags,
  })
  const styleAttribution = getStyleAttribution({
    metadataStyles,
    metadataText,
    selectedStyle,
    queryPlanItem,
  })
  const releaseMetadataSignals = getReleaseMetadataSignals(normalizedTrack)
  const formats = getTrackFormatLabels(normalizedTrack)

  // these tags merge youtube tags with app-level style and format tags.
  const enhancedTags = [
    ...rawTags,
    ...(filters.activeTags || []),
    ...metadataStyles.map((style) => style.toLowerCase()),
    ...formats.map((format) => format.toLowerCase()),
  ]

  return {
    ...normalizedTrack,
    genre: styleAttribution.displayStyle,
    style: styleAttribution.displayStyle,
    styles: styleAttribution.styles,
    discoveredViaStyle: styleAttribution.discoveredViaStyle,
    styleConfidence: styleAttribution.styleConfidence,
    styleSource: styleAttribution.styleSource,
    releaseMetadataSignals,
    format: formats[0] || 'Track',
    formats,
    platform: 'YouTube',
    tags: [...new Set(enhancedTags.map(normalizeTag).filter(Boolean))],
  }
}

// this rejects videos that look like shorts, mixes, spam, or non-music before scoring.
function evaluateVideoQuality(track, filters = {}) {
  if (isLikelyLongFormMix(track)) return { keep: false, reason: 'long-form mix/set' }
  if (filters.hideShorts !== false && isLikelyShort(track)) return { keep: false, reason: 'shorts guard' }

  const title = String(track.title || '')
  if (filters.musicTracksOnly !== false && (
    track.categoryId !== 10 ||
    findHardNonMusicPattern(title) ||
    /\b(compilation|full album|best of|megami[xz])\b/i.test(title)
  )) return { keep: false, reason: 'not an individual music upload' }

  return { keep: true }
}

// this performs one youtube request, records estimated quota use, and handles etag caching.
async function fetchYouTubeJson(url, options = {}) {
  const {
    endpoint = 'youtube.list',
    quotaCost = 1,
    cacheEntry = null,
  } = options
  const requestKey = buildRequestLogKey(url)
  const headers = {}

  // etag headers let youtube return a cheap not-modified response when cached data is still valid.
  if (cacheEntry?.etag) {
    headers['If-None-Match'] = cacheEntry.etag
  }

  if (endpoint === 'search.list') {
    reserveSearchListRequest()
  }

  recordQuotaUsage({
    endpoint,
    cost: quotaCost,
    requestKey,
    cacheStatus: cacheEntry?.etag ? 'conditional-network' : 'network',
  })

  let response

  try {
    response = await fetch(
      url,
      Object.keys(headers).length > 0
        ? { headers }
        : undefined,
    )
  } catch (error) {
    // if a conditional request fails, retry once without the etag before giving up.
    if (endpoint !== 'search.list' && cacheEntry?.etag) {
      if (QUOTA_DEBUG) {
        console.warn('[CrateDigger][youtube] conditional request failed; retrying without ETag', {
          endpoint,
          requestKey,
          error,
        })
      }

      recordQuotaUsage({
        endpoint,
        cost: quotaCost,
        requestKey,
        cacheStatus: 'retry-network',
      })
      response = await fetch(url)
    } else {
      throw error
    }
  }

  // a not-modified response means the cached payload is still usable.
  if (response.status === 304 && cacheEntry?.data) {
    return {
      data: cacheEntry.data,
      etag: cacheEntry.etag || '',
      notModified: true,
    }
  }

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    console.error('[CrateDigger][youtube] full API error:', data)

    // youtube error reasons are copied onto the error so callers can show quota-specific messages.
    const reasons = getYouTubeErrorReasons(data)
    const reason =
      reasons[0] ||
      `HTTP_${response.status}`
    const quotaReason = reasons.find(isYouTubeDailyQuotaReason) || ''
    const error = new Error(`YouTube request failed: ${response.status} (${reason})`)

    error.name = 'YouTubeApiError'
    error.status = response.status
    error.reason = reason
    error.quotaReason = quotaReason
    error.isDailyQuotaExceeded = Boolean(quotaReason)
    error.details = data?.error || null

    throw error
  }

  return {
    data,
    etag: response.headers.get('etag') || data?.etag || cacheEntry?.etag || '',
    notModified: false,
  }
}

// this extracts the raw youtube id from any app track id shape.

// this builds a compact debug row for a scored track.
function chunkArray(values = [], chunkSize = YOUTUBE_VIDEO_DETAILS_BATCH_SIZE) {
  const chunks = []

  for (let index = 0; index < values.length; index += chunkSize) {
    chunks.push(values.slice(index, index + chunkSize))
  }

  return chunks
}

// this appends video ids without duplicates and stops at the discovery limit.
function buildSearchResultCacheKey(queryPlanItem) {
  return JSON.stringify({
    q: queryPlanItem.searchQuery,
    publishedAfter: queryPlanItem.uploadWindow?.after || '',
    publishedBefore: queryPlanItem.uploadWindow?.before || '',
    maxResults: YOUTUBE_RESULTS_PER_QUERY,
    videoCategoryId: '10',
    videoEmbeddable: true,
    videoSyndicated: true,
  })
}

// this builds a stable cache key for batched id requests.
function buildBatchCacheKey(values = []) {
  return uniqueDiscoveryValues(values)
    .sort()
    .join(',')
}

// this pulls video ids out of a youtube search response.
function extractSearchVideoIds(searchResult) {
  return (searchResult?.items || [])
    .map((item) => item.id?.videoId)
    .filter(Boolean)
}

// this extracts the channel fields needed for cheap channel expansion.
// this fetches one youtube search result page for one planned query.
async function fetchYouTubeSearchResult(apiKey, queryPlanItem) {
  const cacheKey = buildSearchResultCacheKey(queryPlanItem)

  return getOrFetchCached(
    searchResultCache,
    cacheKey,
    SEARCH_RESULT_CACHE_TTL_MS,
    async (cacheEntry) => {
      const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search')

      searchUrl.searchParams.set('part', 'snippet')
      searchUrl.searchParams.set('type', 'video')
      searchUrl.searchParams.set('order', 'relevance')
      searchUrl.searchParams.set('maxResults', String(YOUTUBE_RESULTS_PER_QUERY))
      searchUrl.searchParams.set('videoCategoryId', '10')
      searchUrl.searchParams.set('videoEmbeddable', 'true')
      searchUrl.searchParams.set('videoSyndicated', 'true')
      searchUrl.searchParams.set('safeSearch', 'none')
      searchUrl.searchParams.set('q', queryPlanItem.searchQuery)
      searchUrl.searchParams.set('fields', YOUTUBE_SEARCH_FIELDS)
      searchUrl.searchParams.set('key', apiKey)

      // seeded upload windows keep repeated discovery passes varied.
      if (queryPlanItem.uploadWindow) {
        searchUrl.searchParams.set('publishedAfter', queryPlanItem.uploadWindow.after)
        searchUrl.searchParams.set('publishedBefore', queryPlanItem.uploadWindow.before)
      }

      const searchResult = await fetchYouTubeJson(searchUrl.toString(), {
        endpoint: 'search.list',
        quotaCost: YOUTUBE_QUOTA_COSTS.search,
        cacheEntry,
      })

      return {
        data: searchResult.data || { items: [] },
        etag: searchResult.etag,
      }
    },
    { label: 'search.list' },
  )
}

async function fetchYouTubeVideosByIds(apiKey, videoIds = []) {
  const videosById = new Map()
  const uniqueVideoIds = uniqueDiscoveryValues(videoIds.map(cleanYouTubeVideoId).filter(Boolean))
  const missingVideoIds = []

  uniqueVideoIds.forEach((videoId) => {
    const cachedVideo = getFreshCacheEntry(videoDetailsCache, videoId)

    if (cachedVideo) {
      logQuotaCacheHit('videos.list video', videoId)
      videosById.set(videoId, cachedVideo.data)
      return
    }

    missingVideoIds.push(videoId)
  })

  // youtube videos.list accepts batches, so missing ids are grouped before fetching.
  for (const videoIdChunk of chunkArray(missingVideoIds)) {
    const batchKey = buildBatchCacheKey(videoIdChunk)
    const videosResult = await getOrFetchCached(
      videoBatchCache,
      batchKey,
      VIDEO_DETAILS_CACHE_TTL_MS,
      async (cacheEntry) => {
        const videosUrl = new URL('https://www.googleapis.com/youtube/v3/videos')

        videosUrl.searchParams.set('part', 'snippet,statistics,contentDetails,status')
        videosUrl.searchParams.set('id', videoIdChunk.join(','))
        videosUrl.searchParams.set('fields', YOUTUBE_VIDEOS_FIELDS)
        videosUrl.searchParams.set('key', apiKey)

        const videoResult = await fetchYouTubeJson(videosUrl.toString(), {
          endpoint: 'videos.list',
          quotaCost: YOUTUBE_QUOTA_COSTS.videos,
          cacheEntry,
        })

        return {
          data: videoResult.data || { items: [] },
          etag: videoResult.etag,
        }
      },
      { label: 'videos.list' },
    )

    ;(videosResult.items || []).forEach((item) => {
      setCacheEntry(
        videoDetailsCache,
        item.id,
        item,
        VIDEO_DETAILS_CACHE_TTL_MS,
        item.etag || '',
      )
      videosById.set(item.id, item)
    })
  }

  return videosById
}

// this turns fetched youtube video details into normalized app candidates.
function normalizeYouTubeCandidates(videoIds = [], videosById, filters = {}, queryPlanItem = null) {
  return videoIds
    .map((videoId) => normalizeYouTubeVideo(videosById.get(videoId), {
      ...filters,
      discoveryQueryPlanItem: queryPlanItem,
    }))
    .filter(Boolean)
}

// this applies the youtube preflight quality gate and returns accepted candidates plus rejection counts.
function evaluateYouTubeCandidates(candidates = [], filters = {}) {
  const accepted = []
  const rejectedCounts = new Map()

  for (const candidate of candidates) {
    const qualityCheck = evaluateVideoQuality(candidate, filters)

    if (!qualityCheck.keep) {
      incrementReason(rejectedCounts, qualityCheck.reason)
      continue
    }

    accepted.push(candidate)
  }

  return {
    accepted,
    rejectedCounts,
  }
}

// A cold dig uses one search page and at most one batch of video details.
async function fetchYouTubeTracks(query, filters = {}) {
  const apiKey = getApiKey()

  if (!apiKey) {
    return []
  }

  const seedProfile = buildSeedProfile(filters.discoverySeed, filters)
  const queryPlan = buildSeededSearchQueries(query, filters, seedProfile)
  const queueIndex = getDiscoveryQueueIndex(filters)
  const queryPlanItem = queryPlan[queueIndex]
  if (!queryPlanItem) return []

  const searchResult = await fetchYouTubeSearchResult(apiKey, queryPlanItem)
  const videoIds = [...new Set(extractSearchVideoIds(searchResult))].slice(0, YOUTUBE_RESULTS_PER_QUERY)
  if (!videoIds.length) return []

  const videosById = await fetchYouTubeVideosByIds(apiKey, videoIds)
  const candidates = normalizeYouTubeCandidates(videoIds, videosById, filters, queryPlanItem)
  return evaluateYouTubeCandidates(candidates, filters).accepted
}

// this is the main public search entry used by the app.
export async function searchTracks(query = '', filters = {}) {
  const effectiveFilters = {
    ...filters,
    refreshKey: filters.refreshKey ?? 0,
    discoverySeed: filters.discoverySeed ?? '',
  }
  const seedProfile = buildSeedProfile(effectiveFilters.discoverySeed, effectiveFilters)
  const queryPlan = buildSeededSearchQueries(query, effectiveFilters, seedProfile)

  const cacheKey = buildSearchKey(query, effectiveFilters)
  const cachedSearch = getFreshCacheEntry(searchCache, cacheKey)

  // fresh cached results avoid repeat quota use for the same seed and filters.
  if (cachedSearch) {
    logQuotaCacheHit('searchTracks', cacheKey)
    setSearchStatus(
      'youtube',
      false,
      cachedSearch.data.length === 0
        ? 'No clean music tracks found for this search.'
        : 'Live YouTube results loaded.',
      {
        discoverySeed: {
          ...seedProfile,
          queryPlan,
        },
      },
    )

    return cachedSearch.data
  }

  const inFlightKey = `searchTracks:${cacheKey}`

  // in-flight dedupe prevents duplicate network work when react asks twice.
  if (requestInFlightCache.has(inFlightKey)) {
    logQuotaCacheHit('searchTracks in-flight', cacheKey)
    return requestInFlightCache.get(inFlightKey)
  }

  const searchPromise = (async () => {
    const apiKey = getApiKey()

    // without an api key the app can still render, but live youtube results are disabled.
    if (!apiKey) {
      setSearchStatus(
        'youtube',
        false,
        'Live search is unavailable in this build.',
        { isError: true },
      )

      await wait(180)
      return []
    }

    try {
      const apiTracks = await fetchYouTubeTracks(query, effectiveFilters)

      if (Array.isArray(apiTracks)) {
        const tracks = apiTracks

        setSearchStatus(
          'youtube',
          false,
          tracks.length === 0
            ? 'No clean music tracks found for this search.'
            : 'Live YouTube results loaded.',
          {
            discoverySeed: {
              ...seedProfile,
              queryPlan,
            },
          },
        )

        setCacheEntry(searchCache, cacheKey, tracks, TRACK_RESULT_CACHE_TTL_MS)
        return tracks
      }
    } catch (error) {
      console.error('[CrateDigger][youtube] request failed', error)

      // quota errors get a specific status so the overlay can explain what happened.
      if (error?.isSearchRateLimited) {
        const rateLimit = error.rateLimit || getSearchListRateLimitSnapshot()

        setSearchStatus(
          'youtube',
          false,
          getSearchListRateLimitMessage(rateLimit),
          {
            isRateLimited: true,
            rateLimitReason: rateLimit.reason,
            rateLimitResetAt: rateLimit.resetAt,
            rateLimitRemainingMs: rateLimit.remainingMs,
            searchRateLimit: rateLimit,
          },
        )
      } else if (isYouTubeDailyQuotaError(error)) {
        setSearchStatus(
          'youtube',
          false,
          'YouTube API daily quota exceeded. Discovery will resume after the quota resets or you update the API key.',
          {
            isQuotaExceeded: true,
            isRateLimited: false,
            errorReason: error.quotaReason || error.reason || 'quotaExceeded',
          },
        )
      } else {
        setSearchStatus(
          'youtube',
          false,
          'Could not load a new dig. Try again in a moment.',
          { isError: true },
        )
      }

      await wait(180)
      return []
    }

    setSearchStatus('youtube', false, 'Live YouTube results loaded.')
    return []
  })()

  requestInFlightCache.set(inFlightKey, searchPromise)

  try {
    return await searchPromise
  } finally {
    requestInFlightCache.delete(inFlightKey)
  }
}

// this resolves any youtube link or app id into one normalized track.
export async function getTrackById(id) {
  const videoId = extractYouTubeVideoId(id)

  if (!videoId) {
    return null
  }

  return getVideoDetails(videoId)
}

// this placeholder confirms a crate add action for youtube tracks.
export async function addTrackToCrate(trackId, crateId) {
  return {
    ok: true,
    trackId,
    crateId,
  }
}

// Reopen browser bookmarks with current public metadata. These lookups use
// videos.list only; they do not consume search.list calls.
export async function getSavedVideoDetails(trackIds = []) {
  const apiKey = getApiKey()
  const videoIds = [...new Set(trackIds.map(extractYouTubeVideoId).filter(Boolean))]
  if (!apiKey) throw new Error('YouTube search is not configured.')
  if (!videoIds.length) return []
  const details = await fetchYouTubeVideosByIds(apiKey, videoIds)
  return videoIds.map((id) => normalizeYouTubeVideo(details.get(id))).filter(Boolean)
}

// this fetches and normalizes one youtube video by id.
export async function getVideoDetails(videoId, filters = {}) {
  const apiKey = getApiKey()
  const normalizedVideoId = extractYouTubeVideoId(videoId)

  if (!apiKey || !normalizedVideoId) {
    return null
  }

  try {
    const videosById = await fetchYouTubeVideosByIds(apiKey, [normalizedVideoId])
    const video = videosById.get(normalizedVideoId)

    return normalizeYouTubeVideo(video, filters) || null
  } catch (error) {
    console.error('[CrateDigger][youtube] video details failed', error)
    return null
  }
}

export function normalizeYouTubeVideoForTests(video, filters = {}) {
  return normalizeYouTubeVideo(video, filters)
}

// these helpers are exported for tests and small utility callers.
export { extractYouTubeVideoId, parseYouTubeDuration, normalizeYouTubeVideo }
