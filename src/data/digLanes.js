// Editorial search shelves. These phrases are written by hand, not scored
// from YouTube results, engagement, or listening behavior.
const shelves = {
  soul: [
    ['Private-press soul', 'rare private press soul 45 original vinyl', 'Soul singles'],
    ['Quiet storm deep cuts', 'obscure quiet storm r&b vinyl original', 'R&B'],
    ['Soul-jazz instrumentals', 'rare soul jazz instrumental vinyl', 'Jazz & soul'],
  ],
  dub: [
    ['Version sides', 'roots reggae dub version b side vinyl', 'Reggae & dub'],
    ['Studio One versions', 'studio one reggae version vinyl original', 'Label dig'],
  ],
  global: [
    ['West African vinyl', 'rare highlife afrobeat original vinyl single', 'Highlife & afrobeat'],
    ['Brazilian grooves', 'obscure brazilian samba soul original vinyl', 'Brazilian records'],
    ['Japanese jazz cuts', 'obscure japanese jazz fusion original vinyl', 'Jazz & fusion'],
  ],
  garage: [
    ['White-label 2-step', 'uk garage 2 step white label vinyl', '1998–2004 records'],
    ['UKG B-sides', 'uk garage b side dub vinyl', 'Late ’90s / early ’00s'],
    ['Speed garage imports', 'speed garage vinyl dub original', '1996–2000 records'],
    ['Locked On shelf', 'locked on records uk garage vinyl', 'Label dig'],
    ['UKG instrumentals', 'uk garage instrumental dub vinyl', 'Dub cuts'],
  ],
  house: [
    ['Chicago deep cuts', 'chicago house underground vinyl b side', '1988–1998 records'],
    ['Strictly Rhythm shelf', 'strictly rhythm house vinyl dub', 'Label dig'],
    ['Deep house dub mixes', 'underground deep house dub mix vinyl', 'Dub cuts'],
    ['French touch B-sides', 'french house filter house vinyl b side', '1996–2004 records'],
    ['Lo-fi house tapes', 'lofi house cassette original track', 'Tape cuts'],
    ['Vocal house dubs', 'vocal house underground dub vinyl', 'Dub cuts'],
  ],
  techno: [
    ['Detroit imports', 'detroit techno vinyl b side original', '1988–2001 records'],
    ['Dub techno shelf', 'dub techno white label vinyl original track', 'Dub cuts'],
    ['Basic Channel shelf', 'basic channel dub techno original', 'Label dig'],
    ['Minimal B-sides', 'minimal techno vinyl b side original', '12-inch cuts'],
  ],
  jungle: [
    ['Ragga jungle white labels', 'ragga jungle white label vinyl original', '1993–1998 records'],
    ['Liquid B-sides', 'liquid drum and bass vinyl b side original', '12-inch cuts'],
    ['Moving Shadow shelf', 'moving shadow jungle vinyl original', 'Label dig'],
    ['Atmospheric jungle', 'atmospheric jungle vinyl original track', '1993–2001 records'],
  ],
  breakbeat: [
    ['Nu-skool breaks', 'nu skool breaks vinyl b side original', '1997–2005 records'],
    ['Breakbeat white labels', 'underground breakbeat white label vinyl', 'White labels'],
    ['Electro breaks', 'underground electro breakbeat original vinyl', '12-inch cuts'],
  ],
  disco: [
    ['Disco dub cuts', 'underground disco dub 12 inch vinyl', '12-inch cuts'],
    ['Boogie B-sides', 'underground boogie funk vinyl b side', 'Late ’70s / early ’80s'],
    ['Italo imports', 'italo disco original 12 inch vinyl b side', '1980–1991 records'],
  ],
}

const shelfPatterns = [
  ['garage', /garage|2.step|ukg|bassline/],
  ['jungle', /jungle|drum.*bass|dnb/],
  ['breakbeat', /break|electro/],
  ['techno', /techno|minimal/],
  ['disco', /disco|boogie|funk/],
  ['house', /house/],
]

const exclusions = '-shorts -compilation -reaction -tutorial -"dj set"'

export function getDigLanes(style = '') {
  const selected = String(style).trim()
  if (!selected) return Object.values(shelves).flat()
  const match = shelfPatterns.find(([, pattern]) => pattern.test(selected.toLowerCase()))

  // Keep the user's exact genre in the query, even for narrower scene filters.
  const pool = match ? shelves[match[0]] : [
    ['B-sides', 'vinyl b side original', '12-inch cuts'],
    ['White labels', 'underground white label vinyl', 'White labels'],
    ['Dub cuts', 'underground dub mix vinyl', 'Dub cuts'],
    ['Small-label releases', 'independent label original track', 'Label dig'],
  ]
  return pool.map(([label, search, era]) => [label, `${selected} ${search}`, era])
}

export function getLaneSearch(search, { query, format, vibe, activeTags, digDeeperTags }) {
  return [...new Set([
    String(query || '').trim(),
    search,
    format && format !== 'all' ? format : '',
    vibe && vibe !== 'all' ? vibe : '',
    ...(activeTags || []).slice(0, 3),
    ...(digDeeperTags || []).slice(0, 3),
    exclusions,
  ].filter(Boolean))].join(' ')
}

export function selectDigResults(tracks, { maxViews, sortBy, lowViewsOnly, strictCrateDiggingMode, strictGemsOnly } = {}) {
  const cap = maxViews !== 'any' && Number(maxViews) > 0 ? Number(maxViews) : Infinity
  const limit = Math.min(cap, lowViewsOnly || strictCrateDiggingMode || strictGemsOnly ? 50_000 : Infinity)
  const results = tracks.filter((track) => Number(track.views) <= limit)
  const compare = {
    views: (a, b) => Number(b.views) - Number(a.views),
    likes: (a, b) => Number(b.likes) - Number(a.likes),
    newest: (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
  }[sortBy]
  // Stable sort uses the original YouTube response order for ties. The
  // default doesn't sort at all and never reads engagement metrics.
  return compare ? results.sort(compare) : results
}
