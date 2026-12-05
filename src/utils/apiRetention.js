export const MAX_API_DATA_AGE_MS = 24 * 60 * 60 * 1000

export function hasApiDataExpired(checkedAt, now = Date.now()) {
  return !Number.isFinite(checkedAt) || checkedAt > now || now - checkedAt >= MAX_API_DATA_AGE_MS
}

export function getBookmarkIds({ liked = [], gems = [], playlists = [] } = {}) {
  return [...new Set([
    ...liked,
    ...gems,
    ...playlists.flatMap((playlist) => playlist.trackIds || []),
  ].filter((id) => /^yt-[A-Za-z0-9_-]{11}$/.test(id)))]
}
