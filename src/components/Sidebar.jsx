import { useEffect, useMemo, useRef, useState } from 'react'
import { BsArrowRepeat } from 'react-icons/bs'
import { Link } from 'react-router-dom'
import { publicAsset } from '../utils/assetUrl'
import { NAV_ITEMS } from './navItems'

const LIGHT_LOGO_SRC = publicAsset('images/logo.png')
const DARK_LOGO_SRC = publicAsset('images/logo-darkmode.png')

const GENRE_BPM = {
  'uk garage': 132,
  breaks: 130,
  'minimal house': 124,
  'bass house': 126,
  techno: 132,
  'deep house': 122,
  'progressive house': 126,
  electro: 128,
  'afro house': 123,
  'dub techno': 118,
  jungle: 168,
  'minimal techno': 129,
  leftfield: 124,
  'tech house': 126,
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

function parseDuration(durationText) {
  const parts = String(durationText || '')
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

function hashText(value) {
  return String(value || '').split('').reduce((hash, char) => hash + char.charCodeAt(0), 0)
}

function estimateTrackBpm(track) {
  const explicitBpm = Number(track?.bpm)
  if (Number.isFinite(explicitBpm) && explicitBpm >= 70 && explicitBpm <= 190) {
    return explicitBpm
  }

  const genreBpm = GENRE_BPM[String(track?.genre || '').toLowerCase()]
  if (Number.isFinite(genreBpm)) {
    return genreBpm
  }

  return 118 + (hashText(track?.youtubeVideoId || track?.id || 'track') % 18)
}

function isKeyboardEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
}

function Sidebar({
  activeScreen,
  onScreenChange,
  currentTrack = null,
  isPlaying = false,
  playbackProgress = 0,
  isDarkMode = false,
  crateSeed = '',
  onRegenerateSeed,
  onSetSeed,
}) {
  const logoRef = useRef(null)
  const progressSnapshotRef = useRef({ seconds: 0, updatedAt: 0 })
  const smoothImpactRef = useRef(0)
  const beatClockRef = useRef({ bpm: 124, phaseOffset: 0 })
  const [seedCopied, setSeedCopied] = useState(false)
  const [isSetSeedVisible, setIsSetSeedVisible] = useState(false)
  const seedCopyTimerRef = useRef(0)
  const displaySeed = String(crateSeed || '').trim()

  const playbackSnapshotSeconds = useMemo(() => {
    if (!currentTrack) {
      return 0
    }

    const durationSeconds = parseDuration(currentTrack.duration)
    if (durationSeconds <= 0) {
      return 0
    }

    const progressPercent = clamp(Number(playbackProgress) || 0, 0, 100)
    return (progressPercent / 100) * durationSeconds
  }, [currentTrack, playbackProgress])

  useEffect(() => {
    progressSnapshotRef.current = {
      seconds: playbackSnapshotSeconds,
      updatedAt: performance.now(),
    }
  }, [playbackSnapshotSeconds, isPlaying])

  useEffect(() => {
    beatClockRef.current = {
      bpm: estimateTrackBpm(currentTrack),
      phaseOffset: 0,
    }
  }, [currentTrack])

  useEffect(() => {
    const sources = [LIGHT_LOGO_SRC, DARK_LOGO_SRC]
    const preloaders = sources.map((src) => {
      const image = new Image()
      image.src = src
      if (typeof image.decode === 'function') {
        return image.decode().catch(() => undefined)
      }

      return Promise.resolve()
    })

    Promise.all(preloaders).catch(() => undefined)
  }, [])

  useEffect(() => () => {
    if (seedCopyTimerRef.current) {
      window.clearTimeout(seedCopyTimerRef.current)
    }
  }, [])

  useEffect(() => {
    function handleSetSeedReveal(event) {
      if (
        event.repeat ||
        !event.altKey ||
        !event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        isKeyboardEditableTarget(event.target)
      ) {
        return
      }

      if (event.key.toLowerCase() !== 's') {
        return
      }

      event.preventDefault()
      setIsSetSeedVisible((isVisible) => !isVisible)
    }

    window.addEventListener('keydown', handleSetSeedReveal)
    return () => window.removeEventListener('keydown', handleSetSeedReveal)
  }, [])

  useEffect(() => {
    let animationFrameId = 0

    const animateLogo = () => {
      const logo = logoRef.current
      if (logo) {
        const now = performance.now()
        const snapshot = progressSnapshotRef.current
        const snapshotUpdatedAt = snapshot.updatedAt > 0 ? snapshot.updatedAt : now
        const elapsedSeconds = isPlaying ? Math.max((now - snapshotUpdatedAt) / 1000, 0) : 0
        const playbackSeconds = snapshot.seconds + elapsedSeconds
        const beatClock = beatClockRef.current
        const beatPosition = ((playbackSeconds * (beatClock.bpm / 60)) + beatClock.phaseOffset) % 1

        const impact = Math.exp(-beatPosition * 16)
        const rebound = Math.exp(-Math.pow((beatPosition - 0.22) / 0.12, 2))
        const targetImpact = isPlaying ? clamp((impact * 0.92) + (rebound * 0.68), 0, 1) : 0

        const smoothImpact = smoothImpactRef.current + ((targetImpact - smoothImpactRef.current) * 0.23)
        smoothImpactRef.current = smoothImpact

        const squashAmount = smoothImpact * impact
        const stretchAmount = smoothImpact * rebound

        const scaleX = 1 + (squashAmount * 0.16) - (stretchAmount * 0.06)
        const scaleY = 1 - (squashAmount * 0.11) + (stretchAmount * 0.21)

        logo.style.transformOrigin = '50% 100%'
        logo.style.transform = `translate3d(0, 0, 0) scaleX(${scaleX.toFixed(4)}) scaleY(${scaleY.toFixed(4)})`
      }

      animationFrameId = window.requestAnimationFrame(animateLogo)
    }

    animationFrameId = window.requestAnimationFrame(animateLogo)

    return () => {
      window.cancelAnimationFrame(animationFrameId)
    }
  }, [isPlaying])

  async function handleCopySeed() {
    if (!displaySeed) {
      return
    }

    try {
      await navigator.clipboard.writeText(displaySeed)
      setSeedCopied(true)

      if (seedCopyTimerRef.current) {
        window.clearTimeout(seedCopyTimerRef.current)
      }

      seedCopyTimerRef.current = window.setTimeout(() => {
        setSeedCopied(false)
        seedCopyTimerRef.current = 0
      }, 1200)
    } catch {
      setSeedCopied(false)
    }
  }

  return (
    <aside className={`ui-sidebar relative z-40 hidden h-full lg:flex lg:w-[15rem] lg:flex-col ${isDarkMode ? 'theme-dark-chrome' : ''}`}>
      <div className="flex items-center justify-center px-5 pb-4 pt-6">
        <img
          ref={logoRef}
          src={isDarkMode ? DARK_LOGO_SRC : LIGHT_LOGO_SRC}
          alt="Crate Digger"
          className="h-24 w-24 will-change-transform"
          loading="eager"
          decoding="sync"
          fetchPriority="high"
        />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main">
        <p className="ui-eyebrow mb-2 px-3">Navigate</p>
        <div className="space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const isActive = activeScreen === item.id

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onScreenChange(item.id)}
                className={[
                  'ui-raw ui-nav-item',
                  isActive ? 'is-active' : '',
                  item.isGem ? 'is-gem' : '',
                ].join(' ')}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon className="ui-nav-icon" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            )
          })}
        </div>
      </nav>

      {displaySeed && (
        <div className="px-3 pb-4">
          <div className="ui-seed-card">
            <button
              type="button"
              onClick={handleCopySeed}
              className="ui-raw ui-seed-value mono"
              aria-label={`Copy crate seed ${displaySeed}`}
              title="Copy seed"
            >
              <span className="ui-eyebrow block">{seedCopied ? 'Copied' : 'Seed'}</span>
              <span className="block break-all">{displaySeed}</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onRegenerateSeed}
                className="ui-raw ui-chip-button"
              >
                <BsArrowRepeat className="h-3.5 w-3.5" aria-hidden="true" />
                New crate
              </button>

              {isSetSeedVisible && (
                <button
                  type="button"
                  onClick={onSetSeed}
                  className="ui-raw ui-chip-button"
                >
                  Set seed
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="ui-legal-links px-5 pb-5">
        <p>
          Uses YouTube API Services. By using Crates you agree to the{' '}
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service</a>.
        </p>
        <p className="mt-1.5 flex gap-2">
          <Link to="/terms/">Terms</Link>
          <span aria-hidden="true">·</span>
          <Link to="/privacy/">Privacy</Link>
        </p>
      </div>
    </aside>
  )
}

export default Sidebar
