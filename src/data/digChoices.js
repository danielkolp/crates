export const DIG_GROUPS = [
  {
    label: 'Sample hunting',
    entries: [
      ['Vocals & acapellas', 'soul R&B acapella isolated vocals'],
      ['Drum breaks', 'rare funk soul drum break original vinyl'],
      ['Melodic samples', 'obscure jazz soul instrumental vinyl'],
      ['Textures', 'ambient experimental tape music obscure'],
    ],
  },
  {
    label: 'Obscure tracks',
    entries: [
      ['Soul & R&B', 'obscure soul R&B vinyl b side'],
      ['Jazz & funk', 'rare jazz funk 7 inch vinyl'],
      ['House & disco', 'underground house disco dub 12 inch vinyl'],
      ['UK garage & breaks', 'UK garage 2 step breakbeat white label vinyl'],
      ['Dub & reggae', 'roots reggae dub b side vinyl'],
      ['Global records', 'obscure afrobeat highlife original vinyl'],
    ],
  },
]

export function normalizeDigQuery(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 100)
}
