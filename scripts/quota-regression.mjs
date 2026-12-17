import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { clampDockPosition } from '../src/utils/videoDock.js'
import { getBookmarkIds, hasApiDataExpired, MAX_API_DATA_AGE_MS } from '../src/utils/apiRetention.js'
import { DIG_GROUPS, normalizeDigQuery } from '../src/data/digChoices.js'
import { selectDigResults } from '../src/data/digLanes.js'
import { HISTORY_RETENTION_MS, pruneHistory } from '../src/utils/storage.js'

assert.deepEqual(clampDockPosition(530, 999, 250, 250, 375, 720), { left: 117, top: 462 })
assert.deepEqual(clampDockPosition(-100, 100, 300, 245, 1024, 768), { left: 8, top: 100 })
const start = Date.parse('2026-12-05')
const dated = (at) => ({ at: new Date(at).toISOString() })
assert.deepEqual(pruneHistory([
  dated(start - HISTORY_RETENTION_MS - 1),
  dated(start - HISTORY_RETENTION_MS),
  dated(start - HISTORY_RETENTION_MS + 1),
  dated(start + 1),
], start), [dated(start - HISTORY_RETENTION_MS + 1)])

assert.equal(hasApiDataExpired(start, start + MAX_API_DATA_AGE_MS), true)
assert.equal(hasApiDataExpired(start, start + MAX_API_DATA_AGE_MS - 1), false)
assert.deepEqual(getBookmarkIds({
  liked: ['yt-video000001', 'sample-app-id'],
  gems: ['yt-video000001'],
  playlists: [{ trackIds: ['yt-video000003'] }],
}), ['yt-video000001', 'yt-video000003'])

process.env.VITE_YOUTUBE_API_KEY = 'fixture-only'
const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false } })
const liveFetch = globalThis.fetch
const log = console.info
const calls = []
const ids = ['video000001', 'video000002', 'video000003', 'video000004', 'video000005']
const fixture = ids.map((id, i) => ({
  id,
  snippet: {
    publishedAt: '2025-01-01T00:00:00Z', channelTitle: 'Fixture Records',
    categoryId: i === 4 ? '24' : '10',
    title: i === 2 ? 'UKG full album compilation' : `Fixture Records - Cut ${i + 1}`,
  },
  statistics: { viewCount: i === 0 ? '5000' : '1000', likeCount: i === 0 ? '1' : '400', commentCount: '0' },
  contentDetails: { duration: i === 3 ? 'PT20S' : 'PT5M' },
  status: { embeddable: true, ...(i === 1 ? { madeForKids: true } : i === 0 ? { madeForKids: false } : {}) },
}))

try {
  const api = await vite.ssrLoadModule('/src/api/youtubeClient.js')
  console.info = () => {}
  globalThis.fetch = async (input) => {
    const url = new URL(input)
    assert.equal(url.hostname, 'www.googleapis.com')
    calls.push(url)
    if (url.pathname.endsWith('/search')) {
      return Response.json({ items: ids.map((videoId) => ({ id: { videoId } })) })
    }
    assert.equal(url.pathname, '/youtube/v3/videos')
    // Reverse the details response to prove the app preserves search ordering.
    const requested = url.searchParams.get('id').split(',')
    return Response.json({ items: fixture.filter((item) => requested.includes(item.id)).toReversed() })
  }
  const filters = { discoverySeed: '12345678', style: 'UK Garage', hideShorts: true, musicTracksOnly: true }
  const lane = api.createDiscoverySeed(filters.discoverySeed, filters).queryPlan
  assert.equal(lane.length, 1)
  assert.deepEqual(lane, api.createDiscoverySeed(filters.discoverySeed, filters).queryPlan)
  assert.match(lane[0].searchQuery, /uk garage/i)
  const typed = 'Japanese jazz piano'
  const customPlan = api.createDiscoverySeed(filters.discoverySeed, { query: typed }).queryPlan
  assert.equal(customPlan.length, 1)
  assert.equal(customPlan[0].label, typed)
  assert.match(customPlan[0].searchQuery, /^Japanese jazz piano -shorts/)
  for (const { entries } of DIG_GROUPS) {
    for (const [, query] of entries) {
      const [plan] = api.createDiscoverySeed(filters.discoverySeed, { query }).queryPlan
      assert.ok(plan.searchQuery.startsWith(query + ' -shorts'))
    }
  }
  assert.equal(normalizeDigQuery('  dusty   soul  vocals  '), 'dusty soul vocals')
  const surprise = new Set(Array.from({ length: 100 }, (_, i) =>
    api.createDiscoverySeed(String(12345678 + i), {}).queryPlan[0].label))
  assert.ok([...surprise].some((label) => /soul|jazz|African|reggae|version/i.test(label)))

  assert.ok(new Set(Array.from({ length: 32 }, (_, i) =>
    api.createDiscoverySeed(String(12345678 + i), filters).queryPlan[0].label)).size > 2)
  const tracks = await api.searchTracks('', filters)
  assert.deepEqual(calls.map(({ pathname }) => pathname), ['/youtube/v3/search', '/youtube/v3/videos'])
  assert.equal(calls[0].searchParams.get('order'), 'relevance')
  assert.equal(calls[0].searchParams.get('maxResults'), '40')
  assert.equal(calls[1].searchParams.get('id'), ids.join(','))
  assert.deepEqual(tracks.map(({ youtubeVideoId }) => youtubeVideoId), ids.slice(0, 2))
  assert.deepEqual(tracks.map(({ canEmbed }) => canEmbed), [true, false])
  assert.equal(api.normalizeYouTubeVideoForTests(fixture[2]).canEmbed, false)
  assert.match(calls[1].searchParams.get('part'), /status/)
  assert.equal(tracks.some((track) => 'gemScore' in track || 'rankScore' in track), false)
  assert.deepEqual(selectDigResults(tracks, { sortBy: 'relevance' }), tracks)
  assert.equal(selectDigResults(tracks, { maxViews: 1500 })[0].youtubeVideoId, ids[1])
  assert.equal(selectDigResults(tracks, { sortBy: 'likes' })[0].youtubeVideoId, ids[1])
  await api.searchTracks('', filters)
  assert.equal(calls.length, 2, 'Repeated identical digs should reuse the cache')
  api.purgeExpiredApiData(Date.now() + MAX_API_DATA_AGE_MS)
  const reopened = await api.getSavedVideoDetails(['yt-video000002', 'yt-video000001', 'yt-video999999'])
  assert.deepEqual(reopened.map((track) => track.id), ['yt-video000002', 'yt-video000001'])
  assert.equal(calls.length, 3)
  assert.equal(calls.at(-1).pathname, '/youtube/v3/videos', 'Bookmarks revalidate without a search')
  assert.equal(calls.at(-1).searchParams.get('id'), 'video000002,video000001,video999999')
} finally {
  globalThis.fetch = liveFetch
  console.info = log
  await vite.close()
}
console.log('Curated lane, quota budget, YouTube order, local sorting and history retention passed.')
