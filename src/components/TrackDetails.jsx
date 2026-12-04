import { useState } from 'react'
import { BsCheckLg, BsHeartFill, BsShareFill } from 'react-icons/bs'
import EmptyState from './EmptyState'
import PlaylistSaver from './PlaylistSaver'
import ShareModal from './ShareModal'
import TrackSearchLinks from './TrackSearchLinks'
import { getTrackSharePayload } from '../utils/share'

function compactNumber(value) {
  if (value < 1000) return value.toString()

  return new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
}

function TrackDetails({
  track,
  isPlaying,
  isPlaybackLoading = false,
  isLiked = false,
  playlists = [],
  onToggleTrackPlayback,
  onLikeTrack,
  onAddToPlaylist,
  onCreatePlaylist,
}) {
  const [shareOpen, setShareOpen] = useState(false)
  function handleShareTrack() {
    if (!track) {
      return
    }

    setShareOpen(true)
  }

  return (
    <aside className="track-details h-full min-h-0 overflow-y-auto border-t border-zinc-200 bg-zinc-50 xl:overflow-hidden xl:border-t-0">
      {!track && (
        <div className="m-3 border border-zinc-300 bg-white p-5 shadow-[0_1px_1px_rgba(0,0,0,0.03)]">
          <EmptyState
            title="No Track Selected"
            description="Choose a track from Discover to inspect details and save it."
          />
        </div>
      )}

      {track && (
        <div className="track-details-layout flex min-h-full flex-col p-2.5">
          <section className="track-details-hero overflow-hidden border border-zinc-200 bg-white">
            <div className="track-details-artwork-wrap">
              <img
                src={track.artworkUrl}
                alt={track.title}
                className="track-details-hero-image h-full w-full object-cover"
                loading="lazy"
              />
              <div className="track-details-hero-scrim" />
              <div className="track-details-hero-copy">
                <div className="space-y-1">
                  <p className="track-details-title">{track.title}</p>
                  <p className="track-details-artist">{track.artist}</p>
                  <p className="track-details-meta">
                    {track.publishedAt?.slice(0, 4) || '2000'} / {track.genre || 'Underground'}
                  </p>
                </div>

                <div className="track-details-play-row">
                  <button
                    type="button"
                    onClick={() => onToggleTrackPlayback(track.id)}
                    className="tooltip-anchor track-details-play-button group"
                    data-tooltip={isPlaybackLoading ? 'Loading this track' : isPlaying ? 'Pause this track' : 'Play this track'}
                  >
                    {isPlaybackLoading ? (
                      <span className="playback-loading-spinner playback-loading-spinner-sm" aria-hidden="true" />
                    ) : (
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                        {isPlaying ? <path d="M8 6v12M16 6v12" /> : <path d="m8 6 10 6-10 6V6Z" fill="currentColor" stroke="none" />}
                      </svg>
                    )}
                    {isPlaybackLoading ? 'Loading' : isPlaying ? 'Pause' : 'Play'}
                  </button>
                </div>
              </div>
            </div>

            <div className="track-details-stats">
              <p><span>{compactNumber(track.views)}</span> views</p>
              <p><span>{compactNumber(track.likes)}</span> likes</p>
              <p><span>{compactNumber(track.comments)}</span> comments</p>
            </div>
          </section>

          <TrackSearchLinks track={track} compact />

          <section className="track-details-action-module">
            <PlaylistSaver
              track={track}
              playlists={playlists}
              onAddToPlaylist={onAddToPlaylist}
              onCreatePlaylist={onCreatePlaylist}
              compact
              variant="bare"
            />

            <div className="track-details-action-row">
              <button
                type="button"
                onClick={() => {
                  if (!isLiked) {
                    onLikeTrack(track.id)
                  }
                }}
                className={[
                  'tooltip-anchor track-details-save-btn group',
                  isLiked
                    ? 'border border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'border border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-500',
                ].join(' ')}
                data-tooltip={isLiked ? 'Saved to liked' : 'Save this track to Liked'}
              >
                {isLiked ? <BsCheckLg className="h-4 w-4" /> : <BsHeartFill className="h-4 w-4" />}
                {isLiked ? 'Saved' : 'Save'}
              </button>

              <button
                type="button"
                onClick={handleShareTrack}
                className="tooltip-anchor track-details-share-btn hover-swap"
                data-tooltip="Open share options for this track"
              >
                <span className="hover-swap-text">Share</span>
                <BsShareFill className="hover-swap-icon h-4 w-4" />
              </button>
            </div>
          </section>
        </div>
      )}

      <ShareModal
        open={shareOpen}
        payload={track ? getTrackSharePayload(track) : null}
        title={track ? `Share ${track.title}` : 'Share'}
        onClose={() => setShareOpen(false)}
      />
    </aside>
  )
}

export default TrackDetails
