import MovableVideoDock from './MovableVideoDock'
import { useCallback, useEffect, useRef, useState } from 'react'
import { publicAsset } from '../utils/assetUrl'

const SAVE_ICON_SRC = publicAsset('images/heart.png')
const GEM_ICON_SRC = publicAsset('images/diamond.png')
const SKIP_ICON_SRC = publicAsset('images/x.png')
const PLAY_SYNC_RETRY_DELAYS = [0, 80, 180, 360, 700, 1200, 2200, 4000, 6500, 10000]
const DIRECT_PLAY_RETRY_DELAYS = [0, 120, 300, 700, 1400, 2600]

const YOUTUBE_IFRAME_SCRIPT_ID = 'youtube-iframe-api'
let youtubeIframeApiPromise = null

function loadYouTubeIframeApi() {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT)
  }

  if (youtubeIframeApiPromise) {
    return youtubeIframeApiPromise
  }

  youtubeIframeApiPromise = new Promise((resolve, reject) => {
    const previousReadyHandler = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previousReadyHandler?.()
      resolve(window.YT)
    }

    const waitForExistingScript = () => {
      const pollStartedAt = performance.now()
      const pollTimer = window.setInterval(() => {
        if (window.YT?.Player) {
          window.clearInterval(pollTimer)
          resolve(window.YT)
          return
        }

        if (performance.now() - pollStartedAt > 10000) {
          window.clearInterval(pollTimer)
          youtubeIframeApiPromise = null
          reject(new Error('Timed out loading YouTube IFrame API script'))
        }
      }, 100)
    }

    const existingScript = document.getElementById(YOUTUBE_IFRAME_SCRIPT_ID)
    if (existingScript) {
      waitForExistingScript()
      return
    }

    const script = document.createElement('script')
    script.id = YOUTUBE_IFRAME_SCRIPT_ID
    script.src = 'https://www.youtube.com/iframe_api'
    script.async = true
    script.onerror = () => {
      youtubeIframeApiPromise = null
      reject(new Error('Failed to load YouTube IFrame API script'))
    }
    document.head.appendChild(script)
  })

  return youtubeIframeApiPromise
}

function parseDuration(durationText) {
  const raw = String(durationText || '').trim()
  const numeric = Number(raw)

  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric
  }

  const isoMatch = raw.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i)

  if (isoMatch) {
    const hours = Number(isoMatch[1] || 0)
    const minutes = Number(isoMatch[2] || 0)
    const seconds = Number(isoMatch[3] || 0)
    return (hours * 3600) + (minutes * 60) + seconds
  }

  const parts = raw
    .split(':')
    .map((part) => Number(part))

  if (parts.length === 2 && parts.every(Number.isFinite)) {
    return (parts[0] * 60) + parts[1]
  }

  if (parts.length === 3 && parts.every(Number.isFinite)) {
    return (parts[0] * 3600) + (parts[1] * 60) + parts[2]
  }

  return 0
}

function getTrackDurationSeconds(track) {
  const directDuration = Number(track?.durationSeconds)

  if (Number.isFinite(directDuration) && directDuration > 0) {
    return directDuration
  }

  return parseDuration(track?.duration)
}

function formatTime(secondsValue) {
  const totalSeconds = Math.max(0, Math.floor(secondsValue))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

function clampPercent(value) {
  return Math.max(0, Math.min(Number(value) || 0, 100))
}

function configureYouTubeIframe(player) {
  try {
    const iframe = player?.getIframe?.()

    if (!iframe) {
      return
    }

    iframe.setAttribute(
      'allow',
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
    )
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
  } catch {
    // Ignore occasional transient YouTube API errors.
  }
}

function getLoadedYouTubeVideoId(player) {
  try {
    return String(player?.getVideoData?.()?.video_id || '').trim()
  } catch {
    return ''
  }
}

function PlayIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M8 5.5v13l10-6.5L8 5.5Z" />
    </svg>
  )
}

function PauseIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z" />
    </svg>
  )
}

function VolumeIcon({ volume, className = 'h-4 w-4' }) {
  const level = Math.max(0, Math.min(Number(volume) || 0, 100))
  const muted = level === 0
  const low = level > 0 && level < 35
  const high = level >= 35

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 14.5h3.8l4.2 3.6V5.9L8.3 9.5H4.5v5Z" />
      {low && <path strokeLinecap="round" d="M16.2 10.2a3 3 0 0 1 0 3.6" />}
      {high && (
        <>
          <path strokeLinecap="round" d="M16 8.6a5.1 5.1 0 0 1 0 6.8" />
          <path strokeLinecap="round" d="M18.9 6.7a8.1 8.1 0 0 1 0 10.6" />
        </>
      )}
      {muted && <path strokeLinecap="round" d="M16.1 9.6l3.9 4m0-4l-3.9 4" />}
    </svg>
  )
}

function BottomPlayer({
  currentTrack,
  queueCount,
  isPlaying,
  isPlaybackLoading = false,
  progress,
  playbackCommand = null,
  volume,
  onTogglePlay,
  onPlaybackStateChange,
  onPlaybackLoadingChange,
  canSwipeActions,
  isSwipeTrackLiked = false,
  onSwipeSkip,
  onSwipeSave,
  onSwipeGem,
  onVolumeChange,
  onProgressChange,
  onTrackEnd,
  onHeightChange,
  dockBottomInset,
  hideSwipeActions = false,
  isDarkMode = false,
  mobileNav = null,
}) {
  const [isPlayerReady, setIsPlayerReady] = useState(false)
  const [showVideo, setShowVideo] = useState(false)
  const allowedVideoId = currentTrack?.canEmbed ? currentTrack.youtubeVideoId : ''
  const [isScrubbing, setIsScrubbing] = useState(false)
  const [scrubPercent, setScrubPercent] = useState(null)
  const audioHostRef = useRef(null)
  const footerRef = useRef(null)
  const playerRef = useRef(null)
  const isMountedRef = useRef(true)
  const isPlayerCreationPendingRef = useRef(false)
  const progressIntervalRef = useRef(null)
  const loadedVideoIdRef = useRef('')
  const progressValueRef = useRef(0)
  const fallbackTickRef = useRef(0)
  const trackEndedRef = useRef(false)
  const isPlayingRef = useRef(isPlaying)
  const isScrubbingRef = useRef(false)
  const scrubPercentRef = useRef(null)
  const playSyncTimersRef = useRef([])
  const volumeRef = useRef(clampPercent(volume))
  const onPlaybackStateChangeRef = useRef(onPlaybackStateChange)
  const onPlaybackLoadingChangeRef = useRef(onPlaybackLoadingChange)
  const onProgressChangeRef = useRef(onProgressChange)
  const onTrackEndRef = useRef(onTrackEnd)
  const currentTrackIdRef = useRef(currentTrack?.id || null)
  const currentVideoIdRef = useRef(allowedVideoId)
  const trackDurationSeconds = getTrackDurationSeconds(currentTrack)

  const clearPlaySyncTimers = useCallback(() => {
    playSyncTimersRef.current.forEach((timerId) => window.clearTimeout(timerId))
    playSyncTimersRef.current = []
  }, [])

  const setPlaybackLoading = useCallback((nextLoading, trackId = currentTrackIdRef.current) => {
    onPlaybackLoadingChangeRef.current?.(Boolean(nextLoading), trackId || null)
  }, [])

  const completeCurrentTrack = useCallback(() => {
    if (trackEndedRef.current) {
      return
    }

    trackEndedRef.current = true
    clearPlaySyncTimers()
    isPlayingRef.current = false
    setPlaybackLoading(false)
    progressValueRef.current = 100
    fallbackTickRef.current = performance.now()
    onProgressChangeRef.current?.(100)
    onPlaybackStateChangeRef.current?.(false)
    onTrackEndRef.current?.()
  }, [clearPlaySyncTimers, setPlaybackLoading])

  const ensureRequestedVideoLoaded = useCallback((videoId, { shouldPlay = isPlayingRef.current } = {}) => {
    const player = playerRef.current

    if (!player || !videoId) {
      return false
    }

    const playerVideoId = getLoadedYouTubeVideoId(player)
    const needsVideoLoad =
      loadedVideoIdRef.current !== videoId ||
      (playerVideoId && playerVideoId !== videoId)

    if (!needsVideoLoad) {
      return false
    }

    trackEndedRef.current = false

    if (shouldPlay) {
      player.loadVideoById(videoId)
      setPlaybackLoading(true)
    } else {
      player.cueVideoById(videoId)
      setPlaybackLoading(false)
    }

    loadedVideoIdRef.current = videoId
    progressValueRef.current = 0
    fallbackTickRef.current = performance.now()
    onProgressChange?.(0)

    return true
  }, [onProgressChange, setPlaybackLoading])

  const syncYouTubePlayback = useCallback(({ videoId = currentVideoIdRef.current, shouldPlay = isPlayingRef.current, force = false } = {}) => {
    const player = playerRef.current

    if (!isPlayerReady || !player || !videoId || currentVideoIdRef.current !== videoId) {
      return
    }

    try {
      player.setVolume?.(volumeRef.current)
      if (shouldPlay && volumeRef.current > 0) {
        player.unMute?.()
      }

      const loadedNextVideo = ensureRequestedVideoLoaded(videoId, { shouldPlay })

      const playerState = Number(player.getPlayerState?.())
      const playerStates = window.YT?.PlayerState || {}
      const playerIsPlaying =
        playerState === playerStates.PLAYING ||
        playerState === playerStates.BUFFERING

      if (shouldPlay) {
        if (loadedNextVideo || force || !playerIsPlaying) {
          player.playVideo?.()
        }
      } else if (force || playerIsPlaying) {
        player.pauseVideo?.()
      }
    } catch {
      // The IFrame API can throw while a video is still loading. Retries handle that path.
    }
  }, [ensureRequestedVideoLoaded, isPlayerReady])

  const scheduleDirectPlayRetries = useCallback((videoId = currentVideoIdRef.current) => {
    if (!videoId) {
      return
    }

    DIRECT_PLAY_RETRY_DELAYS.forEach((delay) => {
      const timerId = window.setTimeout(() => {
        if (currentVideoIdRef.current !== videoId || !isPlayingRef.current || trackEndedRef.current) {
          return
        }

        try {
          const player = playerRef.current

          if (!player) {
            return
          }

          ensureRequestedVideoLoaded(videoId, { shouldPlay: true })
          player.unMute?.()
          player.setVolume?.(volumeRef.current)
          player.playVideo?.()
        } catch {
          // The IFrame API can throw while a video is still loading. Retries handle that path.
        }
      }, delay)

      playSyncTimersRef.current.push(timerId)
    })
  }, [ensureRequestedVideoLoaded])

  const schedulePlaybackSync = useCallback(({ videoId = currentVideoIdRef.current, shouldPlay = isPlayingRef.current } = {}) => {
    clearPlaySyncTimers()

    if (!videoId) {
      return
    }

    PLAY_SYNC_RETRY_DELAYS.forEach((delay) => {
      const timerId = window.setTimeout(() => {
        if (
          currentVideoIdRef.current !== videoId ||
          isPlayingRef.current !== shouldPlay ||
          (shouldPlay && trackEndedRef.current)
        ) {
          return
        }

        syncYouTubePlayback({
          videoId,
          shouldPlay,
          force: delay === 0 || !shouldPlay,
        })
      }, delay)

      playSyncTimersRef.current.push(timerId)
    })

    if (shouldPlay) {
      scheduleDirectPlayRetries(videoId)
    }
  }, [clearPlaySyncTimers, scheduleDirectPlayRetries, syncYouTubePlayback])

  function runImmediatePlaybackSync(nextPlaying = isPlayingRef.current) {
    const shouldPlay = Boolean(nextPlaying)
    const videoId = currentVideoIdRef.current

    isPlayingRef.current = shouldPlay
    if (shouldPlay) {
      trackEndedRef.current = false
    }
    syncYouTubePlayback({ videoId, shouldPlay, force: true })
    schedulePlaybackSync({ videoId, shouldPlay })
  }

  useEffect(() => {
    if (!onHeightChange || !footerRef.current) {
      return undefined
    }

    const updateHeight = () => {
      const nextHeight = Math.ceil(footerRef.current?.getBoundingClientRect().height || 0)
      if (nextHeight > 0) {
        onHeightChange(nextHeight)
      }
    }

    updateHeight()

    if (!window.ResizeObserver) {
      window.addEventListener('resize', updateHeight)
      return () => {
        window.removeEventListener('resize', updateHeight)
      }
    }

    const resizeObserver = new ResizeObserver(updateHeight)
    resizeObserver.observe(footerRef.current)

    return () => {
      resizeObserver.disconnect()
    }
  }, [currentTrack?.id, onHeightChange])

  useEffect(() => {
    isMountedRef.current = true

    return () => {
      isMountedRef.current = false
      isPlayerCreationPendingRef.current = false
      clearPlaySyncTimers()

      if (progressIntervalRef.current) {
        window.clearInterval(progressIntervalRef.current)
      }

      if (playerRef.current) {
        playerRef.current.destroy()
        playerRef.current = null
      }
    }
  }, [clearPlaySyncTimers])

  useEffect(() => {
    progressValueRef.current = clampPercent(progress)
  }, [progress])

  useEffect(() => {
    onPlaybackStateChangeRef.current = onPlaybackStateChange
  }, [onPlaybackStateChange])

  useEffect(() => {
    onPlaybackLoadingChangeRef.current = onPlaybackLoadingChange
  }, [onPlaybackLoadingChange])

  useEffect(() => {
    onProgressChangeRef.current = onProgressChange
  }, [onProgressChange])

  useEffect(() => {
    onTrackEndRef.current = onTrackEnd
  }, [onTrackEnd])

  useEffect(() => {
    const nextTrackId = currentTrack?.id || null
    const nextVideoId = allowedVideoId
    const trackChanged =
      currentTrackIdRef.current !== nextTrackId ||
      currentVideoIdRef.current !== nextVideoId

    currentTrackIdRef.current = nextTrackId
    currentVideoIdRef.current = nextVideoId

    if (trackChanged) {
      clearPlaySyncTimers()
      if (progressIntervalRef.current) {
        window.clearInterval(progressIntervalRef.current)
        progressIntervalRef.current = null
      }
      progressValueRef.current = 0
      fallbackTickRef.current = performance.now()
      trackEndedRef.current = false
      onProgressChange?.(0)
    }
  }, [currentTrack?.id, allowedVideoId, onProgressChange, clearPlaySyncTimers])

  useEffect(() => {
    isPlayingRef.current = Boolean(isPlaying)
  }, [isPlaying])

  useEffect(() => {
    volumeRef.current = clampPercent(volume)
  }, [volume])

  useEffect(() => {
    isScrubbingRef.current = isScrubbing
  }, [isScrubbing])

  useEffect(() => {
    scrubPercentRef.current = scrubPercent
  }, [scrubPercent])

  useEffect(() => {
    if (allowedVideoId) {
      return
    }

    clearPlaySyncTimers()
    loadedVideoIdRef.current = ''
    progressValueRef.current = 0
    fallbackTickRef.current = 0
    trackEndedRef.current = false
    isPlayingRef.current = false
    setPlaybackLoading(false)
    onProgressChange?.(0)
    onPlaybackStateChange?.(false)

    try {
      playerRef.current?.stopVideo?.()
    } catch {
      // Ignore occasional transient YouTube API errors.
    }
  }, [clearPlaySyncTimers, allowedVideoId, onPlaybackStateChange, onProgressChange, setPlaybackLoading])

  useEffect(() => {
    if (!isPlaying || !allowedVideoId) return undefined
    const reveal = window.setTimeout(() => setShowVideo(true), 0)
    return () => window.clearTimeout(reveal)
  }, [isPlaying, allowedVideoId])

  const videoVisible = Boolean(allowedVideoId && (showVideo || isPlaying || playbackCommand?.shouldPlay))

  useEffect(() => {
    const stopIfHidden = () => {
      if (!document.hidden) return
      clearPlaySyncTimers()
      try { playerRef.current?.pauseVideo?.() } catch { /* Player may be switching tracks. */ }
      if (!isPlayingRef.current) return
      isPlayingRef.current = false
      onPlaybackStateChangeRef.current?.(false)
    }
    document.addEventListener('visibilitychange', stopIfHidden)
    return () => document.removeEventListener('visibilitychange', stopIfHidden)
  }, [clearPlaySyncTimers])

  useEffect(() => {
    if (
      !videoVisible ||
      !allowedVideoId ||
      playerRef.current ||
      isPlayerCreationPendingRef.current ||
      !audioHostRef.current
    ) {
      return undefined
    }

    const initialVideoId = allowedVideoId
    isPlayerCreationPendingRef.current = true

    loadYouTubeIframeApi()
      .then((YT) => {
        if (!isMountedRef.current || !audioHostRef.current || playerRef.current) {
          isPlayerCreationPendingRef.current = false
          return
        }

        playerRef.current = new YT.Player(audioHostRef.current, {
          height: '200',
          width: '200',
          videoId: initialVideoId,
          playerVars: {
            autoplay: 0,
            controls: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (!isMountedRef.current) {
                return
              }

              isPlayerCreationPendingRef.current = false
              setIsPlayerReady(true)
              configureYouTubeIframe(playerRef.current)
              loadedVideoIdRef.current = getLoadedYouTubeVideoId(playerRef.current) || initialVideoId
              try {
                const readyVideoId = currentVideoIdRef.current || initialVideoId

                playerRef.current?.setVolume(volumeRef.current)
                ensureRequestedVideoLoaded(readyVideoId, { shouldPlay: isPlayingRef.current })

                if (isPlayingRef.current) {
                  playerRef.current?.playVideo()
                }

                if (isPlayingRef.current) {
                  scheduleDirectPlayRetries(readyVideoId)
                }
              } catch {
                // Ignore occasional transient YouTube API errors.
              }
            },
            onStateChange: (event) => {
              const playerStates = window.YT?.PlayerState

              if (!playerStates) {
                return
              }

              if (event.data === playerStates.PLAYING && !isPlayingRef.current) {
                setPlaybackLoading(false)
                try {
                  playerRef.current?.pauseVideo()
                } catch {
                  // Ignore occasional transient YouTube API errors.
                }
                return
              }

              if (event.data === playerStates.PLAYING) {
                trackEndedRef.current = false
                setPlaybackLoading(false)
                fallbackTickRef.current = performance.now()
                return
              }

              if (event.data === playerStates.BUFFERING) {
                if (isPlayingRef.current) {
                  setPlaybackLoading(true)
                }
                fallbackTickRef.current = performance.now()
                return
              }

              if (event.data === playerStates.CUED) {
                fallbackTickRef.current = performance.now()
                if (isPlayingRef.current && !trackEndedRef.current) {
                  setPlaybackLoading(true)
                  try {
                    playerRef.current?.playVideo()
                  } catch {
                    // Ignore occasional transient YouTube API errors.
                  }
                  scheduleDirectPlayRetries()
                }
                return
              }

              if (event.data === playerStates.PAUSED) {
                fallbackTickRef.current = performance.now()
                if (isPlayingRef.current && !trackEndedRef.current) {
                  setPlaybackLoading(true)
                  scheduleDirectPlayRetries()
                } else {
                  setPlaybackLoading(false)
                }
                return
              }

              if (event.data === playerStates.ENDED) {
                completeCurrentTrack()
              }
            },
          },
        })
      })
      .catch(() => {
        isPlayerCreationPendingRef.current = false
        if (isMountedRef.current) {
          setIsPlayerReady(false)
        }
      })
  }, [clearPlaySyncTimers, completeCurrentTrack, allowedVideoId, videoVisible, ensureRequestedVideoLoaded, scheduleDirectPlayRetries, setPlaybackLoading])

  useEffect(() => {
    const commandAppliesToTrack =
      playbackCommand?.trackId &&
      currentTrack?.id &&
      playbackCommand.trackId === currentTrack.id
    const desiredShouldPlay = !document.hidden && (commandAppliesToTrack
      ? Boolean(playbackCommand.shouldPlay)
      : Boolean(isPlaying))
    const videoId = allowedVideoId

    isPlayingRef.current = desiredShouldPlay
    setPlaybackLoading(Boolean(desiredShouldPlay && videoId), currentTrack?.id || null)

    if (!isPlayerReady || !playerRef.current || !videoId) {
      return
    }

    schedulePlaybackSync({ videoId, shouldPlay: desiredShouldPlay })

    return () => {
      clearPlaySyncTimers()
    }
  }, [
    clearPlaySyncTimers,
    currentTrack?.id,
    allowedVideoId,
    isPlayerReady,
    isPlaying,
    setPlaybackLoading,
    playbackCommand?.id,
    playbackCommand?.shouldPlay,
    playbackCommand?.trackId,
    schedulePlaybackSync,
  ])

  useEffect(() => {
    if (!isScrubbing) {
      return undefined
    }

    function finalizeScrub() {
      const clampedPercent = clampPercent(scrubPercentRef.current ?? progressValueRef.current)
      const fallbackDuration = trackDurationSeconds

      try {
        const currentDuration = Number(playerRef.current?.getDuration?.() || 0)
        const effectiveDuration = currentDuration > 0 ? currentDuration : fallbackDuration
        if (effectiveDuration > 0) {
          const seekSeconds = (clampedPercent / 100) * effectiveDuration
          playerRef.current?.seekTo(seekSeconds, true)
          if (isPlayingRef.current) {
            playerRef.current?.playVideo()
          } else {
            playerRef.current?.pauseVideo()
          }
        }
      } catch {
        // Ignore occasional transient YouTube API errors.
      }

      progressValueRef.current = clampedPercent
      fallbackTickRef.current = performance.now()
      onProgressChange?.(clampedPercent)
      setIsScrubbing(false)
      setScrubPercent(null)
    }

    window.addEventListener('pointerup', finalizeScrub)
    window.addEventListener('pointercancel', finalizeScrub)

    return () => {
      window.removeEventListener('pointerup', finalizeScrub)
      window.removeEventListener('pointercancel', finalizeScrub)
    }
  }, [isScrubbing, onProgressChange, trackDurationSeconds])

  useEffect(() => {
    if (!allowedVideoId) {
      if (progressIntervalRef.current) {
        window.clearInterval(progressIntervalRef.current)
        progressIntervalRef.current = null
      }
      fallbackTickRef.current = 0
      return undefined
    }

    if (progressIntervalRef.current) {
      window.clearInterval(progressIntervalRef.current)
    }

    fallbackTickRef.current = performance.now()
    progressIntervalRef.current = window.setInterval(() => {
      const tickNow = performance.now()
      let nextPercent = null
      let usedPlayerTimeline = false
      let canUseFallbackTimeline = false

      try {
        const playerStates = window.YT?.PlayerState || {}
        const playerState = Number(playerRef.current?.getPlayerState?.())
        const duration = Number(playerRef.current?.getDuration?.() || 0)
        const currentTime = Number(playerRef.current?.getCurrentTime?.() || 0)
        const loadedPlayerVideoId = getLoadedYouTubeVideoId(playerRef.current)
        const playerVideoMismatch = Boolean(
          currentVideoIdRef.current &&
          loadedPlayerVideoId &&
          loadedPlayerVideoId !== currentVideoIdRef.current,
        )
        const playerTimelineActive =
          playerState === playerStates.PLAYING ||
          playerState === playerStates.BUFFERING
        const playerActivelyPlaying = playerState === playerStates.PLAYING

        canUseFallbackTimeline = playerActivelyPlaying || currentTime > 0

        if (playerState === playerStates.ENDED) {
          completeCurrentTrack()
          return
        }

        if (
          isPlayingRef.current &&
          playerRef.current &&
          !trackEndedRef.current &&
          (!playerTimelineActive || playerVideoMismatch)
        ) {
          ensureRequestedVideoLoaded(currentVideoIdRef.current, { shouldPlay: true })
          playerRef.current.unMute?.()
          playerRef.current.setVolume?.(volumeRef.current)
          playerRef.current.playVideo?.()
        }

        if (duration > 0 && currentTime >= 0 && !playerVideoMismatch) {
          if (playerTimelineActive || currentTime > 0) {
            usedPlayerTimeline = playerActivelyPlaying
            if (playerActivelyPlaying || !isPlayingRef.current) {
              setPlaybackLoading(false)
            }
            nextPercent = Math.min((currentTime / duration) * 100, 100)
          }
        }
      } catch {
        // Ignore occasional transient YouTube API errors.
      }

      if (!isPlayingRef.current) {
        fallbackTickRef.current = tickNow
      }

      if (
        nextPercent === null &&
        isPlayingRef.current &&
        canUseFallbackTimeline &&
        trackDurationSeconds > 0
      ) {
        const previousTick = fallbackTickRef.current || tickNow
        const elapsedMs = Math.max(tickNow - previousTick, 0)
        const elapsedPercent = (elapsedMs / (trackDurationSeconds * 1000)) * 100

        nextPercent = Math.min(progressValueRef.current + elapsedPercent, 99.5)
      }

      if (nextPercent !== null) {
        fallbackTickRef.current = tickNow
        progressValueRef.current = nextPercent
        if (!isScrubbingRef.current) {
          onProgressChange?.(nextPercent)
        }

        if (!isScrubbingRef.current && usedPlayerTimeline && nextPercent >= 100) {
          completeCurrentTrack()
        }
      }
    }, 500)

    return () => {
      if (progressIntervalRef.current) {
        window.clearInterval(progressIntervalRef.current)
        progressIntervalRef.current = null
      }
    }
  }, [completeCurrentTrack, allowedVideoId, ensureRequestedVideoLoaded, onProgressChange, setPlaybackLoading, trackDurationSeconds])

  useEffect(() => {
    if (!isPlayerReady || !playerRef.current) {
      return
    }

    try {
      playerRef.current.setVolume(volumeRef.current)
      if (volumeRef.current <= 0) {
        playerRef.current.mute?.()
      } else {
        playerRef.current.unMute?.()
      }
    } catch {
      // Ignore occasional transient YouTube API errors.
    }
  }, [isPlayerReady, volume])

  const footerClassName = `ui-player ${isDarkMode ? 'is-dark' : ''}`
  const rangeThemeClass = isDarkMode ? 'range-control-dark' : ''
  const displayVolume = clampPercent(volume)
  const hasTrack = Boolean(currentTrack)
  const swipeActionsDisabled = !hasTrack || !canSwipeActions

  const totalSeconds = trackDurationSeconds
  const displayProgress = isScrubbing && scrubPercent !== null ? scrubPercent : progress
  const elapsedSeconds = (displayProgress / 100) * totalSeconds
  const durationLabel = totalSeconds > 0 ? formatTime(totalSeconds) : currentTrack?.duration || '0:00'

  function applySeekPercent(nextPercent) {
    const clampedPercent = clampPercent(nextPercent)
    const fallbackDuration = trackDurationSeconds

    try {
      const currentDuration = Number(playerRef.current?.getDuration?.() || 0)
      const effectiveDuration = currentDuration > 0 ? currentDuration : fallbackDuration
      if (effectiveDuration > 0) {
        const seekSeconds = (clampedPercent / 100) * effectiveDuration
        playerRef.current?.seekTo(seekSeconds, true)
        if (isPlayingRef.current) {
          playerRef.current?.playVideo()
        } else {
          playerRef.current?.pauseVideo()
        }
      }
    } catch {
      // Ignore occasional transient YouTube API errors.
    }

    progressValueRef.current = clampedPercent
    fallbackTickRef.current = performance.now()
    onProgressChange?.(clampedPercent)
  }

  function handleSeekPreview(nextPercent) {
    const clampedPercent = clampPercent(nextPercent)
    setScrubPercent(clampedPercent)
  }

  function beginScrub() {
    if (isScrubbingRef.current) {
      return
    }

    setIsScrubbing(true)
    setScrubPercent(progressValueRef.current)
  }

  function handleTogglePlayClick() {
    const nextPlaying = !isPlayingRef.current
    if (nextPlaying && allowedVideoId) setShowVideo(true)
    runImmediatePlaybackSync(nextPlaying)
    onTogglePlay?.(nextPlaying)
  }

  function handleVolumeInput(nextVolume) {
    const clampedVolume = clampPercent(nextVolume)
    volumeRef.current = clampedVolume

    try {
      playerRef.current?.setVolume?.(clampedVolume)
      if (clampedVolume <= 0) {
        playerRef.current?.mute?.()
      } else {
        playerRef.current?.unMute?.()
      }
    } catch {
      // Ignore occasional transient YouTube API errors.
    }

    onVolumeChange?.(clampedVolume)
  }

  const swipeDupClass = hideSwipeActions ? 'ui-swipe-dup' : ''

  const skipButton = (
    <button
      type="button"
      onClick={onSwipeSkip}
      disabled={swipeActionsDisabled}
      className={`ui-raw ui-player-action is-skip tooltip-anchor ${swipeDupClass}`}
      aria-label="Skip track"
      data-tooltip="Skip track (same as swipe left)"
    >
      <img src={SKIP_ICON_SRC} alt="" className="h-[1.1rem] w-[1.1rem]" draggable={false} />
      {hideSwipeActions && <span className="ui-swipe-action-word" aria-hidden="true">Skip</span>}
    </button>
  )

  const saveButton = (
    <button
      type="button"
      onClick={onSwipeSave}
      disabled={swipeActionsDisabled}
      className={`ui-raw ui-player-action is-save tooltip-anchor ${swipeDupClass} ${isSwipeTrackLiked ? 'is-on' : ''}`}
      aria-label={isSwipeTrackLiked ? 'Saved to liked' : 'Save track'}
      data-tooltip={isSwipeTrackLiked ? 'Saved to liked' : 'Save to liked tracks (same as swipe right)'}
    >
      <img src={SAVE_ICON_SRC} alt="" className="h-[1.1rem] w-[1.1rem]" draggable={false} />
      {hideSwipeActions && <span className="ui-swipe-action-word" aria-hidden="true">Save</span>}
    </button>
  )

  const gemButton = (
    <button
      type="button"
      onClick={onSwipeGem}
      disabled={swipeActionsDisabled}
      className={`ui-raw ui-player-action is-gem tooltip-anchor ${swipeDupClass}`}
      aria-label="Gem track"
      data-tooltip="Mark as gem (same as swipe down)"
    >
      <img src={GEM_ICON_SRC} alt="" className="h-[1.1rem] w-[1.1rem]" draggable={false} />
      {hideSwipeActions && <span className="ui-swipe-action-word" aria-hidden="true">Gem</span>}
    </button>
  )

  const playButton = (
    <button
      type="button"
      onClick={handleTogglePlayClick}
      disabled={!hasTrack}
      className="ui-raw ui-player-play tooltip-anchor"
      aria-label={!hasTrack ? 'Play unavailable' : !allowedVideoId ? 'Watch on YouTube' : isPlaybackLoading ? 'Loading track' : isPlaying ? 'Pause' : 'Play'}
      data-tooltip={!hasTrack ? '' : isPlaybackLoading ? 'Loading track' : isPlaying ? 'Pause playback' : 'Play track'}
    >
      {isPlaybackLoading ? (
        <span className="playback-loading-spinner playback-loading-spinner-sm" aria-hidden="true" />
      ) : isPlaying ? (
        <PauseIcon />
      ) : (
        <PlayIcon />
      )}
    </button>
  )

  return (
    <footer
      ref={footerRef}
      className={footerClassName}
    >
      <div className="ui-player-inner">
        <div className="ui-player-track">
          {hasTrack ? (
            <img
              src={currentTrack.artworkUrl || publicAsset('images/record-placeholder.svg')}
              onError={(event) => {
                const img = event.currentTarget
                const fallback = publicAsset('images/record-placeholder.svg')
                if (!img.src.endsWith(fallback)) img.src = fallback
              }}
              alt={currentTrack.title}
              className="ui-player-art"
              loading="lazy"
            />
          ) : (
            <span className="ui-player-art ui-player-art-empty" aria-hidden="true">
              <PlayIcon className="h-4 w-4" />
            </span>
          )}
          <div className="min-w-0">
            <p className="ui-player-title">{hasTrack ? currentTrack.title : 'No track loaded'}</p>
            <p className="ui-player-sub">{hasTrack ? currentTrack.artist : 'Waiting for the first discovery.'}</p>
            {hasTrack && currentTrack.channelTitle && (
              <p className="ui-player-sub ui-player-channel">{currentTrack.channelTitle}</p>
            )}
          </div>
        </div>

        <div className="ui-player-controls">
          {skipButton}
          {playButton}
          {saveButton}
          {gemButton}
        </div>

        <div className="ui-player-progress">
          <span className="ui-player-time mono text-right">{formatTime(hasTrack ? elapsedSeconds : 0)}</span>
          <div
            className="tooltip-anchor flex flex-1 items-center"
            data-tooltip={hasTrack ? 'Drag to scrub through the current track' : ''}
          >
            <input
              type="range"
              min="0"
              max="100"
              step="0.1"
              value={hasTrack ? displayProgress : 0}
              disabled={!hasTrack}
              onPointerDown={beginScrub}
              onChange={(event) => {
                if (isScrubbingRef.current) {
                  handleSeekPreview(event.target.value)
                  return
                }

                applySeekPercent(event.target.value)
              }}
              className={`range-control ${rangeThemeClass}`}
              style={{ '--range-fill': `${hasTrack ? displayProgress : 0}%` }}
              aria-label={hasTrack ? 'Seek playback' : 'Playback progress unavailable'}
            />
          </div>
          <span className="ui-player-time mono">{durationLabel}</span>
        </div>

        <div className="ui-player-extras">
          <label className="tooltip-anchor ui-player-volume" data-tooltip="Adjust playback volume">
            <VolumeIcon volume={volume} />
            <div className="flex w-24 items-center">
              <input
                type="range"
                min="0"
                max="100"
                value={displayVolume}
                disabled={!hasTrack}
                onChange={(event) => handleVolumeInput(event.target.value)}
                className={`range-control range-control-compact ${rangeThemeClass}`}
                style={{ '--range-fill': `${displayVolume}%` }}
                aria-label="Volume"
              />
            </div>
          </label>
          <span
            className="tooltip-anchor ui-player-queue mono"
            data-tooltip="Tracks remaining in the current queue"
          >
            Queue {queueCount}
          </span>
        </div>

        <MovableVideoDock visible={videoVisible} bottomInset={dockBottomInset} onClose={() => {
          runImmediatePlaybackSync(false)
          setShowVideo(false)
          onTogglePlay?.(false)
        }}>
          <div ref={audioHostRef} />
        </MovableVideoDock>
      </div>

      {mobileNav}
    </footer>
  )
}

export default BottomPlayer
