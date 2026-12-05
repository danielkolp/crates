import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { selectDigResults } from '../src/data/digLanes.js'
import { HISTORY_RETENTION_MS, pruneHistory } from '../src/utils/storage.js'

const start = Date.parse('2026-12-05')
const dated = (at) => ({ at: new Date(at).toISOString() })
assert.deepEqual(pruneHistory([
  dated(start - HISTORY_RETENTION_MS - 1),
  dated(start - HISTORY_RETENTION_MS),
  dated(start - HISTORY_RETENTION_MS + 1),
  dated(start + 1),
], start), [dated(start - HISTORY_RETENTION_MS + 1)])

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
    return Response.json({ items: fixture.toReversed() })
  }
  const filters = { discoverySeed: '12345678', style: 'UK Garage', hideShorts: true, musicTracksOnly: true }
  const lane = api.createDiscoverySeed(filters.discoverySeed, filters).queryPlan
  assert.equal(lane.length, 1)
  assert.deepEqual(lane, api.createDiscoverySeed(filters.discoverySeed, filters).queryPlan)
  assert.match(lane[0].searchQuery, /uk garage/i)
  assert.ok(new Set(Array.from({ length: 32 }, (_, i) =>
    api.createDiscoverySeed(String(12345678 + i), filters).queryPlan[0].label)).size > 2)
  const tracks = await api.searchTracks('', filters)
  assert.deepEqual(calls.map(({ pathname }) => pathname), ['/youtube/v3/search', '/youtube/v3/videos'])
  assert.equal(calls[0].searchParams.get('order'), 'relevance')
  assert.equal(calls[0].searchParams.get('maxResults'), '40')
  assert.equal(calls[1].searchParams.get('id'), ids.join(','))
  assert.deepEqual(tracks.map(({ youtubeVideoId }) => youtubeVideoId), ids.slice(0, 2))
  assert.equal(tracks.some((track) => 'gemScore' in track || 'rankScore' in track), false)
  assert.deepEqual(selectDigResults(tracks, { sortBy: 'relevance' }), tracks)
  assert.equal(selectDigResults(tracks, { maxViews: 1500 })[0].youtubeVideoId, ids[1])
  assert.equal(selectDigResults(tracks, { sortBy: 'likes' })[0].youtubeVideoId, ids[1])
  await api.searchTracks('', filters)
  assert.equal(calls.length, 2, 'Repeated identical digs should reuse the cache')
} finally {
  globalThis.fetch = liveFetch
  console.info = log
  await vite.close()
}
console.log('Curated lane, quota budget, YouTube order, local sorting and history retention passed.')
