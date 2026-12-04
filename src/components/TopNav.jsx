import { BsArrowRepeat, BsInfoCircle, BsMoonStarsFill, BsSunFill } from 'react-icons/bs'
import { publicAsset } from '../utils/assetUrl'
import { getNavLabel } from './navItems'

const LIGHT_LOGO_SRC = publicAsset('images/logo.png')
const DARK_LOGO_SRC = publicAsset('images/logo-darkmode.png')

function clampProgress(value) {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Math.min(Math.max(value, 0), 1)
}

function formatRateLimitTime(ms = 0) {
  const totalSeconds = Math.max(Math.ceil(Number(ms || 0) / 1000), 0)

  if (totalSeconds < 60) {
    return `${totalSeconds}s`
  }

  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`
  }

  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

function getRateLimitHoverLabel(rateLimit) {
  if (rateLimit?.reason === 'session') {
    return 'new session'
  }

  if (rateLimit?.remainingMs > 0) {
    return formatRateLimitTime(rateLimit.remainingMs)
  }

  return 'soon'
}

function TopNav({
  activeScreen,
  isDarkMode,
  isDemoMode = false,
  onToggleTheme,
  searchRateLimit = null,
  crateSeed = '',
  onRegenerateSeed,
}) {
  const showRateLimit = Boolean(searchRateLimit?.isLimited)
  const rateLimitProgress = `${Math.round(clampProgress(searchRateLimit?.progress) * 100)}%`
  const rateLimitHoverLabel = getRateLimitHoverLabel(searchRateLimit)
  const rateLimitAriaLabel = searchRateLimit?.reason === 'session'
    ? 'Rate limited. Start a new browser session to search again.'
    : `Rate limited. ${rateLimitHoverLabel} remaining.`
  const pageTitle = getNavLabel(activeScreen)
  const displaySeed = String(crateSeed || '').trim()

  return (
    <header className={`ui-topbar ${isDarkMode ? 'theme-dark-chrome' : ''}`}>
      <div className="flex min-w-0 items-center gap-3">
        <img
          src={isDarkMode ? DARK_LOGO_SRC : LIGHT_LOGO_SRC}
          alt="Crates"
          className="-my-2 h-14 w-14 shrink-0 object-contain lg:hidden"
          loading="eager"
        />
        <h1 className="ui-topbar-title hidden truncate lg:block">{pageTitle}</h1>
        <span
          className="ui-icon-button tooltip-anchor tooltip-always tooltip-bottom-start top-nav-disclaimer-tooltip"
          data-tooltip="Crates is not affiliated with the content loaded in the app. Videos and metadata are provided by YouTube."
          aria-label="Disclaimer: Crates is not affiliated with loaded content. Videos and metadata are provided by YouTube."
          tabIndex={0}
        >
          <BsInfoCircle className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>

      <div className="flex min-w-0 items-center justify-end gap-2">
        {showRateLimit && (
          <span className="ui-cooldown group" aria-label={rateLimitAriaLabel}>
            <span className="mono inline-flex justify-center text-[11px] font-semibold sm:w-[5.75rem]">
              <span className="group-hover:hidden">cooldown</span>
              <span className="hidden group-hover:inline">{rateLimitHoverLabel}</span>
            </span>
            <span className="ui-cooldown-track hidden sm:block" aria-hidden="true">
              <span className="ui-cooldown-fill" style={{ width: rateLimitProgress }} />
            </span>
          </span>
        )}

        {isDemoMode && <span className="ui-demo-badge mono">Demo</span>}

        {displaySeed && onRegenerateSeed && (
          <button
            type="button"
            onClick={onRegenerateSeed}
            className="ui-raw ui-icon-button tooltip-anchor tooltip-always tooltip-left lg:hidden"
            aria-label={`Regenerate crate (seed ${displaySeed})`}
            data-tooltip="New crate"
          >
            <BsArrowRepeat className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          className="ui-raw ui-icon-button tooltip-anchor tooltip-always tooltip-left"
          aria-label={isDarkMode ? 'Switch to light mode (why would you?)' : 'Switch to dark mode'}
          data-tooltip={isDarkMode ? 'Switch to light mode (why would you?)' : 'Switch to dark mode'}
        >
          {isDarkMode ? <BsSunFill className="h-3.5 w-3.5" aria-hidden="true" /> : <BsMoonStarsFill className="h-3.5 w-3.5" aria-hidden="true" />}
        </button>
      </div>
    </header>
  )
}

export default TopNav
