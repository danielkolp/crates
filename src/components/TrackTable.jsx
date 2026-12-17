import TrackRow from './TrackRow'
import EmptyState from './EmptyState'

function TrackTable({
  tracks,
  isLoading,
  currentTrackId,
  isPlaying,
  playbackLoadingTrackId,
  isDarkMode = false,
  likedTrackIds = [],
  onLikeTrack,
  onRemoveFromLiked,
  onToggleTrackPlayback,
  onSelectTrack,
  onClearFilters,
  hasLoadedTracks = true,
}) {
  const likedTrackIdSet = new Set(likedTrackIds)

  if (isLoading) {
    return (
      <section className="panel p-4">
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={`skeleton-row-${index}`}
              className="h-14 animate-pulse rounded-xl border border-zinc-200 bg-zinc-50"
            />
          ))}
        </div>
      </section>
    )
  }

  if (tracks.length === 0) {
    return (
      <section className="panel p-8">
        <EmptyState
          title={hasLoadedTracks ? "No tracks match these filters" : "Nothing to play yet"}
          description={hasLoadedTracks ? "Try clearing the filters." : "Try another search or pick a crate above."}
        />
        {hasLoadedTracks && onClearFilters && <button type="button" className="ui-raw ui-chip-button mx-auto mt-3 block" onClick={onClearFilters}>Clear filters</button>}
      </section>
    )
  }

  return (
    <section className="panel ui-track-table min-h-0 overflow-hidden">
      <div className="overflow-visible">
        <div className="w-full">
          <div className="track-table-grid track-table-head grid border-b border-zinc-200/30 px-3 py-2.5 text-[11px] font-medium uppercase tracking-[0.08em] text-zinc-500">
            <span>Track</span>
            <span className="hidden md:block">Source</span>
            <span className="track-table-views">Views</span>
            <span className="justify-self-end">Actions</span>
          </div>
          <div className="divide-y divide-zinc-200/30">
            {tracks.map((track) => (
              <TrackRow
                key={track.id}
                track={track}
                isPlaying={isPlaying && currentTrackId === track.id}
                isPlaybackLoading={playbackLoadingTrackId === track.id}
                isDarkMode={isDarkMode}
                isLiked={likedTrackIdSet.has(track.id)}
                onLikeTrack={onLikeTrack}
                onRemoveFromLiked={onRemoveFromLiked}
                onPlay={() => onToggleTrackPlayback(track.id)}
                onSelect={onSelectTrack ? () => onSelectTrack(track.id) : undefined}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

export default TrackTable
