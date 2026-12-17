// Search for the record without claiming its uploader is the artist.
export function buildTrackSearchQuery(track) {
  const rawTitle = String(track?.title ?? '').trim()
  const artist = String(track?.artist ?? '').trim()
  if (!track?.youtubeVideoId) return [artist, rawTitle].filter(Boolean).join(' - ')
  const title = rawTitle
    .replace(/\s*[|｜]\s*(?:(?:side\s*)?[ab]\d?|vinyl\s*rip|official\s*(?:audio|video)|hq)\b.*$/i, '')
    .replace(/\s*\[(?:vinyl\s*rip|official\s*(?:audio|video)|hq)\]\s*$/i, '')
    .trim()
  const channel = String(track.sourceChannelTitle || track.channelTitle || '').trim()
  const topicArtist = /\s+-\s+Topic$/i.test(channel) ? channel.replace(/\s+-\s+Topic$/i, '') : ''
  if (topicArtist && title && !title.toLowerCase().includes(topicArtist.toLowerCase())) {
    return `${topicArtist} - ${title}`
  }
  return title || rawTitle || topicArtist
}
