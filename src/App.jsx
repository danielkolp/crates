import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import Sidebar from './components/Sidebar'
import TopNav from './components/TopNav'
import FilterBar from './components/FilterBar'
import DigSearch from './components/DigSearch'
import TrackTable from './components/TrackTable'
import TrackDetails from './components/TrackDetails'
import BottomPlayer from './components/BottomPlayer'
import MobileTabBar from './components/MobileTabBar'
import CrateList from './components/CrateList'
import EmptyState from './components/EmptyState'
import SwipeMode from './components/SwipeMode'
import TrackCollectionView from './components/TrackCollectionView'
import ToastViewport from './components/ToastViewport'
import HowItWorks from './components/HowItWorks'
import { PrivacyPolicy, TermsOfUse } from './components/LegalPages'
import ApiQuotaOverlay from './components/ApiQuotaOverlay'
import { BsXLg } from 'react-icons/bs'
import { getDemoTracks } from './data/demoTracks'

import {
  getStoredCrates,
  getHistory,
  saveCrates,
  saveHistory,
  buildHistoryEntry,
  pruneHistory,
  HISTORY_RETENTION_MS,
  getLikedTrackIds,
  saveLikedTrackIds,
  getGemTrackIds,
  saveGemTrackIds,
} from './utils/storage'

import {
  addTrackToCrate as addTrackToCrateApi,
  createDiscoverySeed,
  createNumericSeed,
  getLastSearchStatus,
  getSavedVideoDetails,
  clearCachedApiData,
  purgeExpiredApiData,
  getSearchListRateLimitState,
  normalizeNumericSeed,
  searchTracks,
} from './api/youtubeClient'
import { selectDigResults } from './data/digLanes'
import { normalizeDigQuery } from './data/digChoices'
import { getBookmarkIds, MAX_API_DATA_AGE_MS } from './utils/apiRetention'

const SCREEN_TO_PATH = {
  digger: '/search',
  swipe: '/swipe',
  crates: '/crates',
  liked: '/liked',
  gems: '/gems',
  history: '/history',
  'how-it-works': '/how-it-works',
  terms: '/terms',
  privacy: '/privacy',
}

const THEME_STORAGE_KEY = 'music-ui-theme-mode'

const DEFAULT_CRATES = []

const DEFAULT_FILTERS = {
  genre: 'all',
  style: 'all',
  format: 'all',
  vibe: 'all',
  maxViews: 'any',
  minGemScore: 'any',
  lowViewsOnly: false,
  strictGemsOnly: false,
  strictCrateDiggingMode: false,
  musicTracksOnly: true,
  preferTopicChannels: true,
  hideShorts: true,
  sortBy: 'relevance',
  activeTags: [],
}

const DEFAULT_SEARCH_STATUS = {
  source: 'youtube',
  usedFallback: false,
  isQuotaExceeded: false,
  isRateLimited: false,
  message: 'Ready for live YouTube search.',
}

const WIDE_LAYOUT_QUERY = '(min-width: 1280px)'
const TOAST_EXIT_MS = 220
const RATE_LIMIT_PREVIEW_WINDOW_MS = 10 * 1000

function slugifyPlaylistName(value) {
  const slug = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

  return slug || 'playlist'
}

function buildPlaylistId(name, existingPlaylists) {
  const baseId = `playlist-${slugifyPlaylistName(name)}`
  const existingIds = new Set(existingPlaylists.map((playlist) => playlist.id))

  if (!existingIds.has(baseId)) {
    return baseId
  }

  let suffix = 2
  while (existingIds.has(`${baseId}-${suffix}`)) {
    suffix += 1
  }

  return `${baseId}-${suffix}`
}

function withLockedTrackFilters(filters) {
  return {
    ...filters,
    musicTracksOnly: true,
    preferTopicChannels: true,
    hideShorts: true,
  }
}

function getActiveScreen(pathname) {
  if (pathname.startsWith('/swipe')) {
    return 'swipe'
  }

  if (pathname.startsWith('/crates')) {
    return 'crates'
  }

  if (pathname.startsWith('/liked')) {
    return 'liked'
  }

  if (pathname.startsWith('/gems')) {
    return 'gems'
  }

  if (pathname.startsWith('/history')) {
    return 'history'
  }

  if (pathname.startsWith('/how-it-works')) {
    return 'how-it-works'
  }

  if (pathname.startsWith('/terms')) {
    return 'terms'
  }

  if (pathname.startsWith('/privacy')) {
    return 'privacy'
  }

  return 'digger'
}

function getHistoryActionLabel(action) {
  if (action === 'gem') {
    return 'Best Find'
  }

  if (action === 'saved') {
    return 'Saved'
  }

  if (action === 'skipped') {
    return 'Skipped'
  }

  if (action === 'selected') {
    return 'Selected'
  }

  if (action === 'played') {
    return 'Played'
  }

  return action
}

function getHistoryActionClass(action) {
  if (action === 'skipped') {
    return 'border-zinc-300 bg-zinc-100 text-zinc-600'
  }

  if (action === 'saved') {
    return 'border-emerald-300 bg-emerald-50 text-emerald-700'
  }

  if (action === 'gem') {
    return 'border-amber-300 bg-amber-50 text-amber-800'
  }

  if (action === 'played') {
    return 'border-sky-300 bg-sky-50 text-sky-700'
  }

  return 'border-zinc-300 bg-zinc-50 text-zinc-700'
}

function addTracksToCatalog(catalog, tracks = []) {
  const nextCatalog = { ...catalog }

  tracks.forEach((track) => {
    nextCatalog[track.id] = track
  })

  return nextCatalog
}

function App() {
  const location = useLocation()
  const navigate = useNavigate()

  const activeScreen = getActiveScreen(location.pathname)

  const [isDarkMode, setIsDarkMode] = useState(() => {
    try {
      const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)

      if (storedTheme === null) {
        return true
      }

      return storedTheme === 'dark'
    } catch {
      return true
    }
  })

  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [digDeeperTags, setDigDeeperTags] = useState([])
  const [digDeeperActive, setDigDeeperActive] = useState(false)
  const [isLoadingTracks, setIsLoadingTracks] = useState(false)
  const [searchStatus, setSearchStatus] = useState(DEFAULT_SEARCH_STATUS)
  const [searchRateLimit, setSearchRateLimit] = useState(() => getSearchListRateLimitState())
  const [rateLimitPreviewStartedAt, setRateLimitPreviewStartedAt] = useState(0)
  const [isDemoMode, setIsDemoMode] = useState(false)
  const [bookmarkStatus, setBookmarkStatus] = useState('')
  const [allTracks, setAllTracks] = useState([])
  const [loadedLane, setLoadedLane] = useState(null)
  const [digQuery, setDigQuery] = useState('')
  const [showDigFilters, setShowDigFilters] = useState(false)
  const [trackCatalog, setTrackCatalog] = useState({})
  const [selectedTrackId, setSelectedTrackId] = useState(null)
  const [isWideLayout, setIsWideLayout] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia?.(WIDE_LAYOUT_QUERY).matches
  ))
  const [isDetailsSheetOpen, setIsDetailsSheetOpen] = useState(false)
  const [currentTrackId, setCurrentTrackId] = useState(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [playbackCommand, setPlaybackCommand] = useState({ id: 0, trackId: null, shouldPlay: false })
  const [playbackLoadingTrackId, setPlaybackLoadingTrackId] = useState(null)
  const [playerProgress, setPlayerProgress] = useState(0)
  const [volume, setVolume] = useState(72)
  const [playerReservedHeight, setPlayerReservedHeight] = useState(112)
  const [crates, setCrates] = useState(() => getStoredCrates(DEFAULT_CRATES))
  const [likedTrackIds, setLikedTrackIds] = useState(() => getLikedTrackIds())
  const [gemTrackIds, setGemTrackIds] = useState(() => getGemTrackIds())
  const [history, setHistory] = useState(() => getHistory())
  const [swipedTrackIds, setSwipedTrackIds] = useState([])
  const [searchRefreshKey, setSearchRefreshKey] = useState(0)
  const [currentDiscoverySeed, setCurrentDiscoverySeed] = useState(() => normalizeNumericSeed(createNumericSeed()))
  const [swipeTheme, setSwipeTheme] = useState(null)
  const [toasts, setToasts] = useState([])

  const isBookmarkPage = ['crates', 'liked', 'gems'].includes(activeScreen)
  const bookmarkKey = useMemo(() => JSON.stringify(getBookmarkIds({
    liked: likedTrackIds, gems: gemTrackIds, playlists: crates,
  })), [likedTrackIds, gemTrackIds, crates])
  const toastTimersRef = useRef(new Map())

  const filteredTracks = useMemo(() => selectDigResults(allTracks, filters), [allTracks, filters])
  // Raw-statistic display preferences only change the local list.
  const lanePreferences = JSON.stringify(Object.fromEntries(
    Object.entries(filters).filter(([key]) => !['sortBy', 'maxViews', 'lowViewsOnly'].includes(key)),
  ))
  const isDiscoveryPage = activeScreen === 'digger' || activeScreen === 'swipe'
  const tracksById = trackCatalog
  const playbackQueue = activeScreen === 'digger' ? filteredTracks : allTracks
  const selectedTrack = selectedTrackId ? tracksById[selectedTrackId] : null
  const currentTrack = currentTrackId ? tracksById[currentTrackId] : null
  const swipeQueue = filteredTracks
  const likedTrackIdSet = useMemo(() => new Set(likedTrackIds), [likedTrackIds])

  const swipeVisitedSet = useMemo(() => new Set(swipedTrackIds), [swipedTrackIds])

  const remainingSwipeTracks = useMemo(
    () => swipeQueue.filter((track) => !swipeVisitedSet.has(track.id)),
    [swipeQueue, swipeVisitedSet],
  )

  const swipeTrack = remainingSwipeTracks[0] ?? null
  const nextSwipeTracks = remainingSwipeTracks.slice(1, 4)

  const queueCount =
    activeScreen === 'swipe'
      ? isLoadingTracks
        ? 0
        : remainingSwipeTracks.length
      : playbackQueue.length

  const shouldApplyDarkMode = isDarkMode && activeScreen !== 'swipe'
  const shouldApplySwipeDarkMode = isDarkMode && activeScreen === 'swipe'
  const shouldApplyChromeDarkMode = isDarkMode
  const shouldUseSwipeTheme = activeScreen === 'swipe' && swipeTheme
  const visibleSearchRateLimit = useMemo(() => {
    if (!rateLimitPreviewStartedAt) {
      return searchRateLimit
    }

    return {
      isLimited: true,
      reason: 'minute',
      mode: 'preview',
      limit: 2,
      used: 2,
      callsInWindow: 2,
      remainingMs: RATE_LIMIT_PREVIEW_WINDOW_MS,
      resetAt: rateLimitPreviewStartedAt + RATE_LIMIT_PREVIEW_WINDOW_MS,
      windowMs: RATE_LIMIT_PREVIEW_WINDOW_MS,
      progress: 0,
    }
  }, [rateLimitPreviewStartedAt, searchRateLimit])

  const shouldShowSearchNotice =
    Boolean(searchStatus.message) &&
    !isLoadingTracks &&
    (!searchStatus.isQuotaExceeded || allTracks.length > 0) &&
    (searchStatus.isQuotaExceeded || searchStatus.usedFallback || searchStatus.isRateLimited || searchStatus.isError || searchStatus.empty)

  const shouldShowApiQuotaOverlay = Boolean(searchStatus.isQuotaExceeded) && !isDemoMode && allTracks.length === 0

  const swipeThemeStyle =
    shouldUseSwipeTheme
      ? {
          '--swipe-main': swipeTheme.mainColor,
          '--swipe-surface': swipeTheme.surfaceColor,
          '--swipe-card': swipeTheme.cardColor,
          '--swipe-accent': swipeTheme.accentColor,
          '--swipe-text': swipeTheme.textColor,
        }
      : undefined

  const historyItems = useMemo(
    () =>
      history
        .map((entry) => ({
          ...entry,
          track: tracksById[entry.trackId],
        }))
        .filter((item) => item.track),
    [history, tracksById],
  )

  useEffect(() => {
    const mediaQuery = window.matchMedia?.(WIDE_LAYOUT_QUERY)

    if (!mediaQuery) {
      return undefined
    }

    const handleChange = (event) => {
      setIsWideLayout(event.matches)

      if (event.matches) {
        setIsDetailsSheetOpen(false)
      }
    }

    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [])

  useEffect(() => {
    if (!isDetailsSheetOpen) {
      return undefined
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsDetailsSheetOpen(false)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isDetailsSheetOpen])

  useEffect(() => {
    if (location.pathname === '/') {
      navigate('/search', { replace: true })
    }
  }, [location.pathname, navigate])

  useEffect(() => {
    function refreshSearchRateLimit() {
      setSearchRateLimit(getSearchListRateLimitState())
    }

    refreshSearchRateLimit()

    const timerId = window.setInterval(refreshSearchRateLimit, 500)

    return () => {
      window.clearInterval(timerId)
    }
  }, [])

  useEffect(() => {
    function handleRateLimitPreviewKeyDown(event) {
      if (!event.altKey || !event.shiftKey || event.key.toLowerCase() !== 'l') {
        return
      }

      event.preventDefault()
      setRateLimitPreviewStartedAt((startedAt) => (startedAt ? 0 : Date.now()))
    }

    window.addEventListener('keydown', handleRateLimitPreviewKeyDown)

    return () => {
      window.removeEventListener('keydown', handleRateLimitPreviewKeyDown)
    }
  }, [])

  useEffect(() => {
    if (!rateLimitPreviewStartedAt) {
      return undefined
    }

    const timerId = window.setTimeout(() => {
      setRateLimitPreviewStartedAt(0)
    }, RATE_LIMIT_PREVIEW_WINDOW_MS)

    return () => {
      window.clearTimeout(timerId)
    }
  }, [rateLimitPreviewStartedAt])

  useEffect(() => () => {
    toastTimersRef.current.forEach((timerId) => window.clearTimeout(timerId))
    toastTimersRef.current.clear()
  }, [])

  useEffect(() => {
    const stopPlaybackWhenHidden = () => {
      if (!document.hidden) return
      setIsPlaying(false)
      setPlaybackCommand((prev) => prev.shouldPlay ? { ...prev, id: prev.id + 1, shouldPlay: false } : prev)
    }
    document.addEventListener('visibilitychange', stopPlaybackWhenHidden)
    return () => document.removeEventListener('visibilitychange', stopPlaybackWhenHidden)
  }, [])

  useEffect(() => {
    const openedAt = Date.now()
    const expire = () => {
      purgeExpiredApiData()
      // Discard the whole rendered snapshot too. Reloading keeps the route
      // and browser bookmarks, and avoids leaving old video data on screen.
      if (Date.now() - openedAt >= MAX_API_DATA_AGE_MS) {
        clearCachedApiData()
        window.location.reload()
      }
    }
    const timer = window.setTimeout(expire, MAX_API_DATA_AGE_MS)
    const sweep = window.setInterval(expire, 60 * 60 * 1000)
    window.addEventListener('focus', expire)
    window.addEventListener('pageshow', expire)
    document.addEventListener('visibilitychange', expire)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(sweep)
      window.removeEventListener('focus', expire)
      window.removeEventListener('pageshow', expire)
      document.removeEventListener('visibilitychange', expire)
    }
  }, [])

  useEffect(() => {
    const ids = JSON.parse(bookmarkKey)
    if (!isBookmarkPage || isDemoMode || !ids.length) return undefined
    let active = true
    let isRefreshing = false
    let lastAttempt = 0
    const refresh = async () => {
      if (!active || isRefreshing || Date.now() - lastAttempt < 60_000) return
      isRefreshing = true
      lastAttempt = Date.now()
      setBookmarkStatus('Checking saved tracks on YouTube…')
      try {
        const tracks = await getSavedVideoDetails(ids)
        if (!active) return
        const available = new Set(tracks.map((track) => track.id))
        setTrackCatalog((previous) => {
          const next = { ...previous }
          for (const id of ids) if (!available.has(id)) delete next[id]
          return addTracksToCatalog(next, tracks)
        })
        setBookmarkStatus(tracks.length === ids.length ? '' : 'Some saved videos are unavailable on YouTube. Your bookmarks are still saved.')
      } catch {
        if (active) setBookmarkStatus('Could not check YouTube right now. Your bookmarks are still saved.')
      } finally {
        isRefreshing = false
      }
    }
    const begin = window.setTimeout(refresh, 0)
    const recurring = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 12 * 60 * 60 * 1000)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    return () => {
      active = false
      window.clearTimeout(begin)
      window.clearInterval(recurring)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [bookmarkKey, isBookmarkPage, isDemoMode])

  useEffect(() => {
    saveCrates(crates)
  }, [crates])

  useEffect(() => {
    saveLikedTrackIds(likedTrackIds)
  }, [likedTrackIds])

  useEffect(() => {
    saveGemTrackIds(gemTrackIds)
  }, [gemTrackIds])

  useEffect(() => {
    saveHistory(history)
    if (!history.length) return undefined
    const oldestAt = Math.min(...history.map((entry) => Date.parse(entry.at)))
    const expire = () => setHistory((prev) => {
      const next = pruneHistory(prev)
      return next.length === prev.length ? prev : next
    })
    const timer = window.setTimeout(expire, Math.min(2_147_483_647,
      Math.max(oldestAt + HISTORY_RETENTION_MS - Date.now() + 1, 1)))
    const interval = window.setInterval(expire, 60 * 60 * 1000)
    document.addEventListener('visibilitychange', expire)
    window.addEventListener('focus', expire)
    return () => {
      window.clearInterval(interval)
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', expire)
      window.removeEventListener('focus', expire)
    }
  }, [history])

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDarkMode ? 'dark' : 'light')
    } catch {
      // Ignore write failures.
    }
  }, [isDarkMode])

  useEffect(() => {
    if (isDemoMode || !isDiscoveryPage) {
      return undefined
    }

    let isCancelled = false
    const loadingTimer = window.setTimeout(() => {
      if (!isCancelled) {
        setIsLoadingTracks(true)
      }
    }, 0)

    const searchTimer = window.setTimeout(() => {
      async function runSearch() {
        try {
          const searchFilters = withLockedTrackFilters({
            ...JSON.parse(lanePreferences),
            digDeeperTags: digDeeperActive ? digDeeperTags : [],
            refreshKey: searchRefreshKey,
            query: digQuery,
          })
          const discoverySeed = createDiscoverySeed(currentDiscoverySeed, searchFilters)
          const seedKey = normalizeNumericSeed(discoverySeed)
          const tracks = await searchTracks(
            digQuery,
            {
              ...searchFilters,
              discoverySeed,
              discoveryQueueIndex: 0,
              discoveryLoadReason: 'initial',
            },
          )

          if (isCancelled) {
            return
          }

          const latestSearchStatus = getLastSearchStatus()
          setSearchRateLimit(getSearchListRateLimitState())

          if (latestSearchStatus.isRateLimited || latestSearchStatus.isQuotaExceeded || latestSearchStatus.isError) {
            setSearchStatus(latestSearchStatus)
            return
          }

          setCurrentDiscoverySeed(seedKey)
          if (tracks.length === 0) {
            setSearchStatus({ ...latestSearchStatus, empty: true })
            return
          }
          setAllTracks(tracks)
          setLoadedLane(discoverySeed.queryPlan[0])

          setTrackCatalog((prevCatalog) => addTracksToCatalog(prevCatalog, tracks))

          setSelectedTrackId((prev) =>
            prev && tracks.some((track) => track.id === prev) ? prev : tracks[0]?.id ?? null,
          )

          setCurrentTrackId((prev) =>
            prev || tracks[0]?.id || null,
          )

          setSwipedTrackIds([])
          setSearchStatus(latestSearchStatus)
        } catch (error) {
          console.error('[CrateDigger][app] search failed', error)

          if (!isCancelled) {
            setSearchRateLimit(getSearchListRateLimitState())
            setSearchStatus({
              source: 'youtube',
              usedFallback: false,
              isError: true,
              isQuotaExceeded: Boolean(error?.isDailyQuotaExceeded || error?.quotaReason),
              isRateLimited: Boolean(error?.isSearchRateLimited),
              rateLimitReason: error?.rateLimitReason || '',
              rateLimitResetAt: error?.rateLimitResetAt || 0,
              rateLimitRemainingMs: error?.retryAfterMs || 0,
              errorReason: error?.quotaReason || error?.reason,
              message: error?.isSearchRateLimited
                ? error.message
                : 'Could not load a new dig. Try again in a moment.',
            })
          }
        } finally {
          if (!isCancelled) {
            setIsLoadingTracks(false)
          }
        }
      }

      runSearch()
    }, 500)

    return () => {
      isCancelled = true
      window.clearTimeout(loadingTimer)
      window.clearTimeout(searchTimer)
    }
  }, [currentDiscoverySeed, lanePreferences, digQuery, digDeeperActive, digDeeperTags, searchRefreshKey, isDemoMode, isDiscoveryPage])

  useEffect(() => {
    if (activeScreen !== 'swipe' || !swipeTrack || isLoadingTracks) {
      return undefined
    }

    const syncTimer = window.setTimeout(() => {
      setSelectedTrackId(swipeTrack.id)
      if (currentTrackId !== swipeTrack.id) {
        setCurrentTrackId(swipeTrack.id)
        setIsPlaying(false)
        setPlayerProgress(0)
      }
    }, 0)

    return () => {
      window.clearTimeout(syncTimer)
    }
  }, [activeScreen, currentTrackId, isLoadingTracks, swipeTrack])

  function appendHistory(trackId, action) {
    if (!trackId) {
      return
    }

    setHistory((prev) => {
      const nextEntry = buildHistoryEntry(trackId, action)
      return [nextEntry, ...prev].slice(0, 80)
    })
  }

  function requestPlaybackSync(trackId, shouldPlay) {
    const canPlay = Boolean(shouldPlay && tracksById[trackId]?.canEmbed)
    if (shouldPlay && !canPlay) setIsPlaying(false)
    setPlaybackLoadingTrackId(trackId && canPlay ? trackId : null)
    setPlaybackCommand((prev) => ({
      id: prev.id + 1,
      trackId: trackId || null,
      shouldPlay: canPlay,
    }))
  }

  function handlePlaybackStateChange(nextPlaying) {
    setIsPlaying(nextPlaying)

    if (!nextPlaying) {
      setPlaybackLoadingTrackId(null)
    }
  }

  function handlePlaybackLoadingChange(nextLoading, trackId) {
    const resolvedTrackId = trackId || currentTrackId

    setPlaybackLoadingTrackId((prevTrackId) => {
      if (nextLoading) {
        return resolvedTrackId || prevTrackId
      }

      if (!resolvedTrackId || prevTrackId === resolvedTrackId) {
        return null
      }

      return prevTrackId
    })
  }

  function dismissToast(toastId) {
    const timerId = toastTimersRef.current.get(toastId)

    if (timerId) {
      window.clearTimeout(timerId)
      toastTimersRef.current.delete(toastId)
    }

    let shouldScheduleRemoval = false

    setToasts((prev) =>
      prev.map((toast) => {
        if (toast.id !== toastId) {
          return toast
        }

        if (!toast.exiting) {
          shouldScheduleRemoval = true
        }

        return {
          ...toast,
          exiting: true,
        }
      }),
    )

    if (shouldScheduleRemoval) {
      const removalTimerId = window.setTimeout(() => {
        setToasts((prev) => prev.filter((toast) => toast.id !== toastId))
        toastTimersRef.current.delete(toastId)
      }, TOAST_EXIT_MS)

      toastTimersRef.current.set(toastId, removalTimerId)
    }
  }

  function pushToast({ tone = 'success', title, message }) {
    const toastId = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`

    setToasts((prev) => [
      {
        id: toastId,
        tone,
        title,
        message,
        exiting: false,
      },
      ...prev,
    ].slice(0, 4))

    const timerId = window.setTimeout(() => {
      dismissToast(toastId)
    }, tone === 'error' ? 5200 : 3600)

    toastTimersRef.current.set(toastId, timerId)
  }

  function getTrackTitle(trackId) {
    return tracksById[trackId]?.title || 'Track'
  }

  function handleScreenChange(screenId) {
    const nextPath = SCREEN_TO_PATH[screenId] ?? '/search'
    navigate(nextPath)
  }

  function handleSelectTrack(trackId) {
    setSelectedTrackId(trackId)
    appendHistory(trackId, 'selected')
  }

  function handleInspectTrack(trackId) {
    handleSelectTrack(trackId)

    if (!isWideLayout) {
      setIsDetailsSheetOpen(true)
    }
  }

  function syncSwipeQueueToTrack(trackId) {
    if (!trackId) {
      return
    }

    const catalogTrack = tracksById[trackId]
    const queue = allTracks.some((track) => track.id === trackId)
      ? allTracks
      : catalogTrack
        ? [catalogTrack, ...allTracks]
        : allTracks

    if (catalogTrack && !allTracks.some((track) => track.id === trackId)) {
      setAllTracks((prev) => (prev.some((track) => track.id === trackId) ? prev : [catalogTrack, ...prev]))
    }

    const targetIndex = queue.findIndex((track) => track.id === trackId)
    setSwipedTrackIds(targetIndex > 0 ? queue.slice(0, targetIndex).map((track) => track.id) : [])
  }

  function openYouTubeIfNotEmbeddable(trackId) {
    const track = tracksById[trackId]
    if (!track?.youtubeVideoId || track.canEmbed) return false
    window.open(`https://www.youtube.com/watch?v=${encodeURIComponent(track.youtubeVideoId)}`, '_blank', 'noopener,noreferrer')
    return true
  }

  function handlePlayTrack(trackId) {
    if (!trackId || openYouTubeIfNotEmbeddable(trackId)) {
      return
    }

    syncSwipeQueueToTrack(trackId)
    setIsPlaying(false)
    setPlayerProgress(0)
    setCurrentTrackId(trackId)
    setSelectedTrackId(trackId)
    setIsPlaying(true)
    requestPlaybackSync(trackId, true)
    appendHistory(trackId, 'played')
  }

  function handleToggleTrackPlayback(trackId, nextPlaying = null) {
    if (!trackId || openYouTubeIfNotEmbeddable(trackId)) {
      return
    }

    if (currentTrackId === trackId) {
      const shouldPlay = typeof nextPlaying === 'boolean' ? nextPlaying : !isPlaying

      setSelectedTrackId(trackId)
      setIsPlaying(shouldPlay)
      requestPlaybackSync(trackId, shouldPlay)
      return
    }

    handlePlayTrack(trackId)
  }

  function handleTogglePlayback(nextPlaying = null) {
    const shouldPlay = typeof nextPlaying === 'boolean' ? nextPlaying : !isPlaying

    if (activeScreen === 'swipe' && swipeTrack?.id && currentTrackId !== swipeTrack.id) {
      handlePlayTrack(swipeTrack.id)
      return
    }

    if (!currentTrackId || !tracksById[currentTrackId]) {
      const fallbackTrack = swipeTrack || filteredTracks[0] || allTracks[0]

      if (fallbackTrack?.id) {
        handlePlayTrack(fallbackTrack.id)
      }

      return
    }

    if (shouldPlay && openYouTubeIfNotEmbeddable(currentTrackId)) return
    setIsPlaying(shouldPlay)
    requestPlaybackSync(currentTrackId, shouldPlay)
  }

  function handleSwipeTogglePlayback(nextPlaying = null) {
    if (swipeTrack?.id) {
      handleToggleTrackPlayback(swipeTrack.id, nextPlaying)
      return
    }

    handleTogglePlayback(nextPlaying)
  }

  async function handleLikeTrack(trackId) {
    if (!trackId) {
      pushToast({
        tone: 'error',
        title: 'Could not save track',
        message: 'No track was selected.',
      })
      return
    }

    if (likedTrackIds.includes(trackId)) {
      pushToast({
        tone: 'info',
        title: 'Already in Liked',
        message: getTrackTitle(trackId),
      })
      return
    }

    setLikedTrackIds((prev) => (prev.includes(trackId) ? prev : [trackId, ...prev]))

    try {
      await addTrackToCrateApi(trackId, 'liked-tracks')
      pushToast({
        title: 'Saved to Liked',
        message: getTrackTitle(trackId),
      })
    } catch (error) {
      console.error('[CrateDigger][app] failed to add liked track', error)
      pushToast({
        tone: 'error',
        title: 'Liked locally, sync failed',
        message: 'The track was saved in this browser but the remote action failed.',
      })
    }
  }

  async function handleGemTrack(trackId) {
    if (!trackId) {
      return
    }

    setGemTrackIds((prev) => (prev.includes(trackId) ? prev : [trackId, ...prev]))
    setLikedTrackIds((prev) => (prev.includes(trackId) ? prev : [trackId, ...prev]))

    try {
      await addTrackToCrateApi(trackId, 'gems')
    } catch (error) {
      console.error('[CrateDigger][app] failed to add gem track', error)
    }
  }

  function handleRemoveFromCrate(trackId, crateId) {
    setCrates((prev) =>
      prev.map((crate) =>
        crate.id === crateId
          ? {
              ...crate,
              trackIds: crate.trackIds.filter((id) => id !== trackId),
            }
          : crate,
      ),
    )

    const crate = crates.find((item) => item.id === crateId)
    pushToast({
      title: 'Removed from playlist',
      message: crate ? `${getTrackTitle(trackId)} removed from ${crate.name}.` : getTrackTitle(trackId),
    })
  }

  function handleCreatePlaylist({ name, description = 'Custom playlist', trackId } = {}) {
    const playlistName = String(name || '').trim()
    if (!playlistName) {
      pushToast({
        tone: 'error',
        title: 'Playlist needs a name',
      })
      return ''
    }

    const playlistId = buildPlaylistId(playlistName, crates)
    const initialTrackIds = trackId ? [trackId] : []

    setCrates((prev) => [
      {
        id: playlistId,
        name: playlistName,
        description,
        trackIds: initialTrackIds,
      },
      ...prev,
    ])

    pushToast({
      title: 'Playlist created',
      message: trackId
        ? `${getTrackTitle(trackId)} added to ${playlistName}.`
        : playlistName,
    })

    return playlistId
  }

  function handleAddTrackToPlaylist(trackId, playlistId) {
    if (!trackId || !playlistId) {
      pushToast({
        tone: 'error',
        title: 'Could not add to playlist',
        message: 'Choose a track and playlist first.',
      })
      return
    }

    const playlist = crates.find((crate) => crate.id === playlistId)

    if (!playlist) {
      pushToast({
        tone: 'error',
        title: 'Playlist not found',
        message: 'Create a playlist first, then try again.',
      })
      return
    }

    if (playlist.trackIds.includes(trackId)) {
      pushToast({
        tone: 'info',
        title: 'Already in playlist',
        message: `${getTrackTitle(trackId)} is already in ${playlist.name}.`,
      })
      return
    }

    setCrates((prev) =>
      prev.map((crate) =>
        crate.id === playlistId
          ? {
              ...crate,
              trackIds: crate.trackIds.includes(trackId) ? crate.trackIds : [trackId, ...crate.trackIds],
            }
          : crate,
      ),
    )

    pushToast({
      title: 'Added to playlist',
      message: `${getTrackTitle(trackId)} added to ${playlist.name}.`,
    })
  }

  function handleDeletePlaylist(playlistId) {
    const playlist = crates.find((crate) => crate.id === playlistId)

    if (!playlist) {
      pushToast({
        tone: 'error',
        title: 'Playlist not found',
      })
      return
    }

    setCrates((prev) => prev.filter((crate) => crate.id !== playlistId))
    pushToast({
      title: 'Playlist deleted',
      message: playlist.name,
    })
  }

  function handleRemoveFromLiked(trackId) {
    if (!likedTrackIds.includes(trackId)) {
      pushToast({
        tone: 'error',
        title: 'Track was not in Liked',
        message: getTrackTitle(trackId),
      })
      return
    }

    setLikedTrackIds((prev) => prev.filter((id) => id !== trackId))
    pushToast({
      title: 'Removed from Liked',
      message: getTrackTitle(trackId),
    })
  }

  function handleRemoveFromGems(trackId) {
    setGemTrackIds((prev) => prev.filter((id) => id !== trackId))
  }

  function handleStartDigging() {
    if (!selectedTrack) {
      return
    }

    setDigDeeperTags(selectedTrack.tags.slice(0, 4))
    setDigDeeperActive(true)
    navigate('/search')
  }

  function handleClearDigDeeper() {
    setDigDeeperActive(false)
    setDigDeeperTags([])
  }

  function handleBrowseDemoTracks() {
    const demoTracks = getDemoTracks()
    const firstTrackId = demoTracks[0]?.id ?? null

    setIsDemoMode(true)
    setIsLoadingTracks(false)
    setAllTracks(demoTracks)
    setTrackCatalog((prevCatalog) => {
      const nextCatalog = { ...prevCatalog }

      demoTracks.forEach((track) => {
        nextCatalog[track.id] = track
      })

      return nextCatalog
    })
    setSelectedTrackId(firstTrackId)
    setCurrentTrackId(firstTrackId)
    setSwipedTrackIds([])
    setIsPlaying(false)
    setPlayerProgress(0)
    setCurrentDiscoverySeed('demo')
    setSearchStatus({
      source: 'demo',
      usedFallback: true,
      isQuotaExceeded: false,
      isRateLimited: false,
      message: 'Demo tracks loaded. Live YouTube search is paused while you browse the app demo.',
    })
    navigate('/search')

    pushToast({
      tone: 'info',
      title: 'Demo loaded',
      message: `${demoTracks.length} demo tracks added to the browser.`,
    })
  }

  function handleRetryApiQuotaSearch() {
    setIsDemoMode(false)
    setIsLoadingTracks(true)
    setSearchStatus(DEFAULT_SEARCH_STATUS)
    setSearchRefreshKey((prev) => prev + 1)
  }

  function handleStartDig(query = '') {
    if (isLoadingTracks || (!isDemoMode && (visibleSearchRateLimit.isLimited || searchStatus.isQuotaExceeded))) return
    const nextQuery = normalizeDigQuery(query)
    setIsDemoMode(false)
    setIsLoadingTracks(true)
    setFilters((prev) => withLockedTrackFilters({ ...DEFAULT_FILTERS, sortBy: prev.sortBy }))
    setDigDeeperTags([])
    setDigQuery(nextQuery)
    let seed = createNumericSeed()
    if (!nextQuery) {
      for (let attempt = 0; attempt < 12; attempt += 1) {
        if (createDiscoverySeed(seed, DEFAULT_FILTERS).queryPlan[0].label !== loadedLane?.label) break
        seed = createNumericSeed()
      }
    }
    setCurrentDiscoverySeed(normalizeNumericSeed(seed))
  }

  function handleClearFilters() {
    setFilters((prev) => withLockedTrackFilters({ ...DEFAULT_FILTERS, sortBy: prev.sortBy }))
    setDigDeeperTags([])
    setSwipedTrackIds([])
  }

  function handleRegenerateSeed() {
    if (!isDemoMode && (visibleSearchRateLimit.isLimited || searchStatus.isQuotaExceeded)) {
      pushToast({ tone: 'info', title: 'New digs are paused', message: 'You can keep playing tracks from your current batch.' })
      return
    }
    handleStartDig()
  }

  function handleSetDiscoverySeed() {
    const enteredSeed = window.prompt(
      'Set discovery seed',
      currentDiscoverySeed === 'demo' ? '' : currentDiscoverySeed,
    )

    if (enteredSeed === null) {
      return
    }

    const hasDigits = /\d/.test(enteredSeed)

    if (!hasDigits) {
      pushToast({
        tone: 'error',
        title: 'Seed needs a number',
        message: 'Paste a seed from the sidebar or console seed scan.',
      })
      return
    }

    const nextSeed = normalizeNumericSeed(enteredSeed)

    setIsDemoMode(false)
    setIsLoadingTracks(true)
    setSwipedTrackIds([])
    setSearchStatus(DEFAULT_SEARCH_STATUS)
    setDigQuery('')
    setCurrentDiscoverySeed(nextSeed)
    setSearchRefreshKey((prev) => prev + 1)
    navigate('/search')

    pushToast({
      tone: 'info',
      title: 'Seed set',
      message: `Searching seed ${nextSeed}.`,
    })
  }

  function handleSwipeAdvance({ forcePlaybackAdvance = false } = {}) {
    const currentSwipeTrack = swipeTrack

    if (!currentSwipeTrack) {
      return
    }

    const nextSwiped = new Set(swipedTrackIds)
    nextSwiped.add(currentSwipeTrack.id)
    const nextTrack = swipeQueue.find((track) => !nextSwiped.has(track.id))
    const nextSwipedTrackIds = Array.from(nextSwiped)

    const hasConsumedSwipeBatch = swipeQueue.length > 0 && nextSwiped.size >= swipeQueue.length

    if (hasConsumedSwipeBatch) {

      if (!isDemoMode) {
        setSwipedTrackIds(nextSwipedTrackIds)
        return
      }

      setSwipedTrackIds([])
      return
    }

    setSwipedTrackIds(nextSwipedTrackIds)

    if (nextTrack && (activeScreen === 'swipe' || forcePlaybackAdvance)) {
      setPlayerProgress(0)
      setCurrentTrackId(nextTrack.id)
      setSelectedTrackId(nextTrack.id)
      const continuePlaying = isPlaying && nextTrack.canEmbed
      setIsPlaying(continuePlaying)
      requestPlaybackSync(nextTrack.id, continuePlaying)
    }
  }

  function handleSwipeSave() {
    if (!swipeTrack) {
      return
    }

    const trackId = swipeTrack.id
    appendHistory(trackId, 'saved')
    handleSwipeAdvance({ forcePlaybackAdvance: activeScreen !== 'swipe' })
    void handleLikeTrack(trackId)
  }

  function handleSwipeSkip() {
    if (!swipeTrack) {
      return
    }

    const trackId = swipeTrack.id
    appendHistory(trackId, 'skipped')
    handleSwipeAdvance({ forcePlaybackAdvance: activeScreen !== 'swipe' })
  }

  function handleSwipeGem() {
    if (!swipeTrack) {
      return
    }

    const trackId = swipeTrack.id
    appendHistory(trackId, 'gem')
    handleSwipeAdvance({ forcePlaybackAdvance: activeScreen !== 'swipe' })
    void handleGemTrack(trackId)
  }

  function handleBottomSwipeSkip() {
    if (!swipeTrack) {
      return
    }

    handleSwipeSkip()
  }

  function handleBottomSwipeSave() {
    if (!swipeTrack) {
      return
    }

    handleSwipeSave()
  }

  function handleBottomSwipeGem() {
    if (!swipeTrack) {
      return
    }

    handleSwipeGem()
  }

  return (
    <div
      className={`app-grid overflow-hidden bg-zinc-100 text-zinc-900 ${
        shouldApplyDarkMode ? 'theme-dark' : ''
      } ${!isDarkMode ? 'theme-light-cream' : ''
      } ${shouldUseSwipeTheme ? 'theme-swipe' : ''} ${
        shouldApplySwipeDarkMode ? 'theme-swipe-dark' : ''
      } ${activeScreen === 'digger' ? 'discover-tooltips-disabled' : ''
      } ${shouldApplyChromeDarkMode ? 'ui-dark' : ''}`}
      style={{ height: `calc(100dvh - ${playerReservedHeight}px)`, '--ui-player-h': `${playerReservedHeight}px`, ...swipeThemeStyle }}
    >
      <Sidebar
        activeScreen={activeScreen}
        onScreenChange={handleScreenChange}
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        playbackProgress={playerProgress}
        isDarkMode={shouldApplyChromeDarkMode}
        crateSeed={currentDiscoverySeed}
        onRegenerateSeed={handleRegenerateSeed}
        onSetSeed={handleSetDiscoverySeed}
      />

      <section className="ui-content flex h-full min-h-0 min-w-0 flex-col">
        <TopNav
          activeScreen={activeScreen}
          isDarkMode={shouldApplyChromeDarkMode}
          isDemoMode={isDemoMode}
          onToggleTheme={() => setIsDarkMode((prev) => !prev)}
          searchRateLimit={visibleSearchRateLimit}
          crateSeed={currentDiscoverySeed}
          onRegenerateSeed={handleRegenerateSeed}
        />

        <div
          className={[
            'grid min-h-0 flex-1 overflow-hidden',
            activeScreen === 'digger'
              ? 'grid-cols-1 xl:grid-cols-[minmax(0,1fr)_21rem]'
              : 'grid-cols-1',
          ].join(' ')}
        >
          <main
            className={[
              'ui-main',
              activeScreen === 'swipe' ? 'min-h-0 overflow-hidden' : 'min-h-0 overflow-y-auto',
            ].join(' ')}
          >
            {isBookmarkPage && bookmarkKey !== '[]' && bookmarkStatus && (
              <p role="status" className="panel mb-3 px-4 py-2 text-sm">{bookmarkStatus}</p>
            )}
            <Routes>
              <Route path="/" element={<Navigate to="/search" replace />} />

              <Route
                path="/search"
                element={
                  <div className="space-y-4">
                    {shouldShowSearchNotice && (
                      <div className="ui-notice flex flex-col gap-2 border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 sm:flex-row sm:items-center sm:justify-between">
                        <span>{searchStatus.message}{allTracks.length > 0 && ' Your previous dig is still loaded.'}</span>
                        {(isDemoMode || (!searchStatus.isQuotaExceeded && !visibleSearchRateLimit.isLimited && !searchStatus.usedFallback)) && (
                          <button
                            type="button"
                            onClick={handleRetryApiQuotaSearch}
                            className="h-8 shrink-0 rounded-lg border border-amber-900/40 bg-white/70 px-3 text-xs font-semibold transition hover:border-amber-950 hover:bg-amber-950 hover:text-white"
                          >
                            {isDemoMode ? 'Try live search' : 'Retry dig'}
                          </button>
                        )}
                      </div>
                    )}

                    <DigSearch onDig={handleStartDig} onSurprise={() => handleStartDig()}
                      isBusy={isLoadingTracks} isCoolingDown={!isDemoMode && visibleSearchRateLimit.isLimited}
                      isQuotaExhausted={Boolean(searchStatus.isQuotaExceeded)}
                      loadedLane={loadedLane} isDemoMode={isDemoMode}
                      trackCount={allTracks.length} />
                    <button type="button" className="ui-raw ui-chip-button min-h-11"
                      aria-expanded={showDigFilters} aria-controls="dig-filters"
                      onClick={() => setShowDigFilters((previous) => !previous)}>
                      {showDigFilters ? 'Hide filters' : 'Filters & sort'}
                    </button>
                    <div id="dig-filters" hidden={!showDigFilters}>
                      <FilterBar tracks={allTracks} filters={filters} onChangeFilters={setFilters}
                        digDeeperTags={digDeeperTags} digDeeperActive={digDeeperActive}
                        onClearDigDeeper={handleClearDigDeeper} />
                    </div>

                    <TrackTable
                      tracks={filteredTracks}
                      isLoading={isLoadingTracks && !allTracks.length}
                      hasLoadedTracks={allTracks.length > 0}
                      onSelectTrack={handleInspectTrack}
                      onToggleTrackPlayback={handleToggleTrackPlayback}
                      selectedTrackId={selectedTrackId}
                      currentTrackId={currentTrackId}
                      isPlaying={isPlaying}
                      playbackLoadingTrackId={playbackLoadingTrackId}
                      isDarkMode={shouldApplyChromeDarkMode}
                      playbackProgress={playerProgress}
                      likedTrackIds={likedTrackIds}
                      onLikeTrack={handleLikeTrack}
                      onClearFilters={handleClearFilters}
                    />
                  </div>
                }
              />

              <Route
                path="/swipe"
                element={
                  <SwipeMode
                    track={swipeTrack}
                    nextTracks={nextSwipeTracks}
                    tracks={allTracks}
                    filters={filters}
                    onChangeFilters={setFilters}
                    playlists={crates}
                    isLoading={isLoadingTracks}
                    isDarkMode={shouldApplyChromeDarkMode}
                    isPlaying={Boolean(swipeTrack && isPlaying && currentTrackId === swipeTrack.id)}
                    isPlaybackLoading={Boolean(swipeTrack && playbackLoadingTrackId === swipeTrack.id)}
                    isLiked={Boolean(swipeTrack && likedTrackIdSet.has(swipeTrack.id))}
                    onNewCrate={handleRegenerateSeed}
                    onReplayBatch={() => setSwipedTrackIds([])}
                    onClearFilters={handleClearFilters}
                    filteredTrackCount={swipeQueue.length}
                    isNewDigCoolingDown={!isDemoMode && visibleSearchRateLimit.isLimited}
                    onSave={handleSwipeSave}
                    onSkip={handleSwipeSkip}
                    onGem={handleSwipeGem}
                    onAddToPlaylist={handleAddTrackToPlaylist}
                    onCreatePlaylist={handleCreatePlaylist}
                    onTogglePlayback={handleSwipeTogglePlayback}
                    onThemeChange={setSwipeTheme}
                  />
                }
              />

              <Route
                path="/crates"
                element={
                  <CrateList
                    crates={crates}
                    tracksById={tracksById}
                    selectedTrackId={selectedTrackId}
                    onSelectTrack={handleSelectTrack}
                    onPlayTrack={handlePlayTrack}
                    onCreatePlaylist={handleCreatePlaylist}
                    onDeletePlaylist={handleDeletePlaylist}
                    onRemoveFromCrate={handleRemoveFromCrate}
                  />
                }
              />

              <Route
                path="/liked"
                element={
                  <TrackCollectionView
                    collectionId="liked-tracks"
                    title="Liked Tracks"
                    description="Everything you save from Search and Swipe mode lands here."
                    trackIds={likedTrackIds}
                    tracksById={tracksById}
                    selectedTrackId={selectedTrackId}
                    onSelectTrack={handleSelectTrack}
                    onPlayTrack={handlePlayTrack}
                    likedTrackIds={likedTrackIds}
                    onRemoveTrack={handleRemoveFromLiked}
                    sharePath="/liked"
                  />
                }
              />

              <Route
                path="/gems"
                element={
                  <TrackCollectionView
                    collectionId="gems"
                    title="Gems"
                    description="Diamond picks from swipe mode."
                    trackIds={gemTrackIds}
                    tracksById={tracksById}
                    selectedTrackId={selectedTrackId}
                    onSelectTrack={handleSelectTrack}
                    onPlayTrack={handlePlayTrack}
                    onRemoveTrack={handleRemoveFromGems}
                    sharePath="/gems"
                  />
                }
              />

              <Route
                path="/history"
                element={
                  <section className="panel space-y-3 p-4">
                    <header className="flex items-center justify-between border-b border-zinc-200 pb-3">
                      <h2 className="text-lg font-semibold">Your Discovery History</h2>
                      <span className="mono text-xs text-zinc-500">
                        {historyItems.length} {historyItems.length === 1 ? 'track' : 'tracks'}
                      </span>
                    </header>

                    {historyItems.length === 0 && (
                      <EmptyState
                        title="History is empty"
                        description="Select or play a track to start building your discovery timeline."
                      />
                    )}

                    {historyItems.length > 0 && (
                      <div className="space-y-2">
                        {historyItems.map((item, index) => (
                          <div
                            key={item.id}
                            className="flex w-full items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-3 text-left"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              <span className="mono hidden text-xs text-zinc-500 sm:inline">
                                {String(index + 1).padStart(2, '0')}
                              </span>

                              <img
                                src={item.track.artworkUrl}
                                alt={item.track.title}
                                className="aspect-square h-10 w-10 rounded-lg border border-zinc-200 object-cover"
                                loading="lazy"
                              />

                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{item.track.title}</p>
                                <p className="truncate text-xs text-zinc-500">{item.track.artist}</p>
                              </div>
                            </div>

                            <div className="ml-3 flex items-center gap-2">
                              <span className={`chip capitalize ${getHistoryActionClass(item.action)}`}>
                                {getHistoryActionLabel(item.action)}
                              </span>

                              <button
                                type="button"
                                onClick={() => handlePlayTrack(item.track.id)}
                                className="tooltip-anchor tooltip-left rounded-lg border border-zinc-300 px-2 py-1 text-xs font-medium transition hover:border-emerald-500 hover:bg-emerald-500 hover:text-white"
                                data-tooltip="Play this track"
                              >
                                Play
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                }
              />

              <Route path="/how-it-works" element={<HowItWorks />} />

              <Route path="/terms" element={<TermsOfUse />} />

              <Route path="/privacy" element={<PrivacyPolicy />} />

              <Route path="/settings" element={<Navigate to="/search" replace />} />
            </Routes>
          </main>

          {activeScreen === 'digger' && isWideLayout && (
            <TrackDetails
              track={selectedTrack}
              isPlaying={isPlaying && currentTrackId === selectedTrack?.id}
              isPlaybackLoading={Boolean(selectedTrack && playbackLoadingTrackId === selectedTrack.id)}
              onToggleTrackPlayback={handleToggleTrackPlayback}
              onLikeTrack={handleLikeTrack}
              playlists={crates}
              onAddToPlaylist={handleAddTrackToPlaylist}
              onCreatePlaylist={handleCreatePlaylist}
              isLiked={Boolean(selectedTrack && likedTrackIdSet.has(selectedTrack.id))}
              onStartDigging={handleStartDigging}
            />
          )}
        </div>
      </section>

      <BottomPlayer
        currentTrack={currentTrack}
        queueCount={queueCount}
        isPlaying={isPlaying}
        isPlaybackLoading={Boolean(currentTrack && playbackLoadingTrackId === currentTrack.id)}
        progress={playerProgress}
        playbackCommand={playbackCommand}
        volume={volume}
        onTogglePlay={handleTogglePlayback}
        onPlaybackStateChange={handlePlaybackStateChange}
        onPlaybackLoadingChange={handlePlaybackLoadingChange}
        canSwipeActions={Boolean(swipeTrack)}
        isSwipeTrackLiked={Boolean(swipeTrack && likedTrackIdSet.has(swipeTrack.id))}
        onSwipeSkip={handleBottomSwipeSkip}
        onSwipeSave={handleBottomSwipeSave}
        onSwipeGem={handleBottomSwipeGem}
        onVolumeChange={setVolume}
        onProgressChange={setPlayerProgress}
        onTrackEnd={() => {
          setIsPlaying(false)
          setPlaybackLoadingTrackId(null)
          if (currentTrack?.id) {
            requestPlaybackSync(currentTrack.id, false)
          }
        }}
        onHeightChange={setPlayerReservedHeight}
        dockBottomInset={playerReservedHeight + 12}
        hideSwipeActions={activeScreen === 'swipe'}
        isDarkMode={shouldApplyChromeDarkMode}
        mobileNav={<MobileTabBar activeScreen={activeScreen} onScreenChange={handleScreenChange} />}
      />

      {activeScreen === 'digger' && !isWideLayout && isDetailsSheetOpen && selectedTrack && (
        <div className="ui-sheet" role="dialog" aria-modal="true" aria-label="Track details">
          <button
            type="button"
            className="ui-raw ui-sheet-backdrop"
            aria-label="Close track details"
            onClick={() => setIsDetailsSheetOpen(false)}
          />
          <div className="ui-sheet-panel">
            <div className="ui-sheet-handle-row">
              <span className="ui-sheet-handle" aria-hidden="true" />
              <button
                type="button"
                className="ui-raw ui-icon-button ui-sheet-close"
                aria-label="Close track details"
                onClick={() => setIsDetailsSheetOpen(false)}
              >
                <BsXLg className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <TrackDetails
              track={selectedTrack}
              isPlaying={isPlaying && currentTrackId === selectedTrack?.id}
              isPlaybackLoading={Boolean(selectedTrack && playbackLoadingTrackId === selectedTrack.id)}
              onToggleTrackPlayback={handleToggleTrackPlayback}
              onLikeTrack={handleLikeTrack}
              playlists={crates}
              onAddToPlaylist={handleAddTrackToPlaylist}
              onCreatePlaylist={handleCreatePlaylist}
              isLiked={Boolean(selectedTrack && likedTrackIdSet.has(selectedTrack.id))}
              onStartDigging={handleStartDigging}
            />
          </div>
        </div>
      )}

      <ToastViewport toasts={toasts} onDismiss={dismissToast} />

      {shouldShowApiQuotaOverlay && (
        <ApiQuotaOverlay
          isDarkMode={shouldApplyChromeDarkMode}
          onRetry={handleRetryApiQuotaSearch}
          onBrowseDemo={handleBrowseDemoTracks}
        />
      )}
    </div>
  )
}

export default App
