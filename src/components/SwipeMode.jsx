import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LuArrowLeft, LuArrowRight, LuChevronDown, LuGem, LuHeart, LuPause, LuPlay } from 'react-icons/lu'
import YouTubeIcon from './YouTubeIcon'
import { publicAsset } from '../utils/assetUrl'
import { getGenreFilterOptions } from '../utils/filterTracks'
import GenreDropdown from './GenreDropdown'
import PlaylistSaver from './PlaylistSaver'
import TrackSearchLinks from './TrackSearchLinks'
import './SwipeMode.css'

const PLACEHOLDER = publicAsset('images/record-placeholder.svg')
const EXIT_MS = 165
const LABELS = { skip: 'Skip', save: 'Save', gem: 'Gem' }
const GENRE_THEME = {
  '--genre-picker-bg': 'var(--deck-paper)', '--genre-picker-border': 'var(--deck-line)',
  '--genre-picker-text': 'var(--deck-ink)', '--genre-picker-muted': 'var(--deck-muted)',
  '--genre-picker-hover': 'var(--deck-bg)', '--genre-picker-active-bg': 'var(--deck-key)',
  '--genre-picker-active-border': 'var(--deck-key)', '--genre-picker-active-text': 'var(--deck-key-ink)',
}
const DETAIL_SURFACE = { background: 'var(--deck-paper)', borderColor: 'var(--deck-line)', color: 'var(--deck-ink)' }
const SHORTCUTS = { arrowleft: 'skip', j: 'skip', arrowright: 'save', l: 'save', arrowdown: 'gem', g: 'gem' }

function gestureAction(dx, dy, threshold, touch) {
  if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy) * 1.15) return dx < 0 ? 'skip' : 'save'
  if (!touch && dy >= threshold && dy > Math.abs(dx) * 1.15) return 'gem'
  return null
}

function SwipeMode({
  track, nextTracks = [], tracks = [], filters = {}, onChangeFilters,
  playlists = [], isLoading, isDarkMode, isPlaying, isPlaybackLoading, isLiked,
  onNewCrate, onReplayBatch, onClearFilters, filteredTrackCount = 0, remainingCount = 0,
  isNewDigCoolingDown, onSave, onSkip, onGem, onAddToPlaylist, onCreatePlaylist, onTogglePlayback,
}) {
  const cardRef = useRef(null)
  const pointer = useRef(null)
  const frame = useRef(0)
  const exit = useRef(null)
  const [dragReady, setDragReady] = useState(false)
  const [notice, setNotice] = useState('')
  const trackId = track?.id
  const genreOptions = useMemo(() => getGenreFilterOptions(tracks), [tracks])
  const selectedStyle = filters.style && filters.style !== 'all' ? filters.style : filters.genre || 'all'

  const clearGesture = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
    pointer.current = null
    const card = cardRef.current
    if (card) {
      card.closest('.record-deck__sleeve')?.style.removeProperty('--next-lift')
      delete card.dataset.dragging
      delete card.dataset.intent
      card.style.removeProperty('transform')
    }
  }, [])

  useLayoutEffect(() => {
    clearGesture()
    return () => {
      clearGesture()
      clearTimeout(exit.current)
      exit.current = null
    }
  }, [trackId, clearGesture])

  const commit = useCallback((action) => {
    const active = cardRef.current
    if (!active || !trackId || exit.current !== null) return
    const { title } = track
    const apply = () => {
      exit.current = null
      active.closest('.record-deck__sleeve')?.style.removeProperty('--next-lift')
      delete active.dataset.exit
      delete active.dataset.intent
      active.style.removeProperty('transform')
      setNotice(`${action === 'gem' ? 'Marked as a gem' : action === 'save' ? 'Saved to Liked' : 'Skipped'}: ${title}`)
      if (action === 'skip') onSkip()
      else if (action === 'save') onSave()
      else onGem()
    }
    cancelAnimationFrame(frame.current)
    frame.current = 0
    pointer.current = null
    delete active.dataset.dragging
    active.dataset.intent = action
    active.closest('.record-deck__sleeve')?.style.setProperty('--next-lift', '0px')
    setDragReady(true)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply()
    } else {
      active.dataset.exit = action
      active.style.transform = action === 'gem'
        ? 'translate3d(0, 60px, 0)'
        : `translate3d(${action === 'skip' ? '-' : ''}55%, 8px, 0) rotate(${action === 'skip' ? '-' : ''}9deg)`
      exit.current = window.setTimeout(apply, EXIT_MS)
    }
  }, [trackId, track, onGem, onSave, onSkip])

  useEffect(() => {
    if (!trackId) return undefined
    function onKey(event) {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.target?.closest?.('button, a, input, textarea, select, summary, [contenteditable], [role="listbox"], [role="dialog"]')) return
      const key = event.key.toLowerCase()
      if (SHORTCUTS[key]) {
        event.preventDefault()
        commit(SHORTCUTS[key])
      } else if (key === ' ' || key === 'k') {
        event.preventDefault()
        onTogglePlayback?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [trackId, commit, onTogglePlayback])

  function start(event) {
    if (!event.isPrimary || event.button !== 0 || pointer.current || exit.current !== null) return
    const card = event.currentTarget
    pointer.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      dx: 0, dy: 0, touch: event.pointerType === 'touch',
      threshold: Math.min(95, Math.max(52, card.clientWidth * 0.22)),
    }
    card.setPointerCapture(event.pointerId)
  }

  function move(event) {
    const drag = pointer.current
    if (!drag || drag.id !== event.pointerId) return
    drag.dx = event.clientX - drag.x
    drag.dy = event.clientY - drag.y
    const card = event.currentTarget
    if (drag.touch && !drag.horizontal) {
      if (Math.abs(drag.dx) < 8 || Math.abs(drag.dx) < Math.abs(drag.dy) * 1.15) return
      drag.horizontal = true
    }
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      if (pointer.current !== drag) return
      const { dx, dy, touch, threshold } = drag
      card.dataset.dragging = ''
      card.style.transform = `translate3d(${dx}px, ${touch ? 0 : dy * 0.55}px, 0) rotate(${Math.max(-11, Math.min(11, dx / 15))}deg)`
      const action = gestureAction(dx, dy, threshold * 0.67, touch)
      card.closest('.record-deck__sleeve')?.style.setProperty('--next-lift', `${Math.round(-14 * Math.min(1, Math.abs(dx) / threshold))}px`)
      if (action) card.dataset.intent = action
      else delete card.dataset.intent
    })
  }

  function finish(event) {
    const drag = pointer.current
    if (!drag || drag.id !== event.pointerId) return
    const action = gestureAction(event.clientX - drag.x, event.clientY - drag.y, drag.threshold, drag.touch)
    if (action) commit(action)
    else clearGesture()
  }

  function cancel(event) {
    if (pointer.current?.id === event.pointerId) clearGesture()
  }

  const playbackLabel = isPlaybackLoading ? 'Loading track' : isPlaying ? 'Pause track' : track?.canEmbed ? 'Play track' : 'Open on YouTube'
  const next = nextTracks[0]

  return (
    <section className={`record-deck${isDarkMode ? ' record-deck--dark' : ''}`} aria-label="Swipe Mode">
      <div className="record-deck__wrap">
        <header className="record-deck__header">
          <div><p className="record-deck__eyebrow">Find your next record</p><h2>Swipe Mode</h2></div>
          {genreOptions.length > 0 && (
            <GenreDropdown value={selectedStyle} options={genreOptions} totalCount={tracks.length}
              onChange={(value) => onChangeFilters?.((prev) => ({ ...prev, genre: value, style: value }))}
              align="right" style={GENRE_THEME} />
          )}
        </header>
        <p className="sr-only" role="status" aria-live="polite">{notice}</p>
        {isLoading && !track ? (
          <div className="record-deck__empty" role="status">Looking through the crates…</div>
        ) : !track ? (
          <div className="record-deck__empty">
            <h3>{filteredTrackCount ? 'End of this dig' : 'No tracks match'}</h3>
            <p>{filteredTrackCount ? 'Go through this batch again without a new search.' : 'Clear your filters or start another dig.'}</p>
            <div>
              <button type="button" onClick={filteredTrackCount ? onReplayBatch : onClearFilters}>{filteredTrackCount ? 'Replay this dig' : 'Clear filters'}</button>
              <button type="button" disabled={isNewDigCoolingDown} onClick={onNewCrate}>{isNewDigCoolingDown ? 'New dig cooling down' : 'Start a new dig'}</button>
            </div>
          </div>
        ) : (
          <div className="record-deck__grid">
            <div className="record-deck__main">
              <div className="record-deck__cardtop"><span>Now digging</span><span>{remainingCount || 1} left</span></div>
              <div className="record-deck__sleeve">
                {next && <div className="record-deck__back-sleeve" aria-hidden="true" /> }
                <article ref={cardRef} key={trackId} className="record-deck__card" aria-label={track.title}
                  onPointerDown={start} onPointerMove={move} onPointerUp={finish}
                  onPointerCancel={cancel} onLostPointerCapture={cancel}>
                  <div className="record-deck__art">
                    <img src={track.artworkUrl || PLACEHOLDER} alt="" decoding="async" draggable="false"
                      onError={({ currentTarget }) => { if (!currentTarget.src.endsWith(PLACEHOLDER)) currentTarget.src = PLACEHOLDER }} />
                    <span className="record-deck__source">{track.youtubeVideoId ? <YouTubeIcon /> : 'Demo track'}</span>
                    <span className="record-deck__stamps" aria-hidden="true">
                      <span data-action="skip">Skip</span><span data-action="save">Save</span><span data-action="gem">Gem</span>
                    </span>
                  </div>
                  <div className="record-deck__track">
                    <div><h3>{track.title}</h3><p>{track.sourceChannelTitle || track.channelTitle || track.artist}</p></div>
                  </div>
                </article>
              </div>
              <div className="record-deck__actions" aria-label="Track actions">
                <button type="button" onClick={() => commit('skip')} aria-label="Skip track"><LuArrowLeft aria-hidden="true" />{LABELS.skip}</button>
                <button type="button" className="record-deck__play" aria-label={playbackLabel} onClick={() => onTogglePlayback?.()}>
                  {isPlaybackLoading ? <span className="playback-loading-spinner" aria-hidden="true" /> : isPlaying ? <LuPause aria-hidden="true" /> : <LuPlay aria-hidden="true" />}
                  {isPlaybackLoading ? 'Loading' : isPlaying ? 'Pause' : track.canEmbed ? 'Play' : 'Watch'}
                </button>
                <button type="button" onClick={() => commit('save')} aria-label="Save track"><LuHeart aria-hidden="true" />{isLiked ? 'Saved' : LABELS.save}</button>
                <button type="button" onClick={() => commit('gem')} aria-label="Gem track"><LuGem aria-hidden="true" />{LABELS.gem}</button>
              </div>
              <p className="record-deck__hint">{dragReady ? '← Skip · Save →' : 'Swipe left to skip or right to save'}</p>
            </div>
            <aside className="record-deck__aside" aria-label="Dig details">
              {next && (
                <div className="record-deck__next"><div><p>Up next</p><h4>{next.title}</h4></div><LuArrowRight aria-hidden="true" /></div>
              )}
              <details className="record-deck__details">
                <summary>Track details & playlists <LuChevronDown aria-hidden="true" /></summary>
                <div className="record-deck__details-body">
                  <div className="record-deck__tags">
                    {[...new Set([track.genre, ...(track.tags || [])])].filter(Boolean).slice(0, 5).map((tag) => <span key={tag}>{tag}</span>)}
                  </div>
                  <TrackSearchLinks track={track} variant="swipe" compact surfaceStyle={DETAIL_SURFACE} />
                  <PlaylistSaver track={track} playlists={playlists} onAddToPlaylist={onAddToPlaylist} onCreatePlaylist={onCreatePlaylist} compact surfaceStyle={DETAIL_SURFACE} controlStyle={DETAIL_SURFACE} />
                </div>
              </details>
            </aside>
          </div>
        )}
      </div>
    </section>
  )
}

export default SwipeMode
