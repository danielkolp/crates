import {
  LuHistory,
  LuListMusic,
  LuCompass,
  LuGem,
  LuHeart,
  LuCircleHelp,
  LuLayers3,
} from 'react-icons/lu'

// Single source of truth for app navigation (sidebar, top bar, mobile tab bar).
export const NAV_ITEMS = [
  { id: 'digger', label: 'Discover', shortLabel: 'Discover', icon: LuCompass },
  { id: 'swipe', label: 'Swipe Mode', shortLabel: 'Swipe', icon: LuLayers3 },
  { id: 'crates', label: 'Playlists', shortLabel: 'Playlists', icon: LuListMusic },
  { id: 'liked', label: 'Liked', shortLabel: 'Liked', icon: LuHeart },
  { id: 'gems', label: 'Gems', shortLabel: 'Gems', icon: LuGem, isGem: true },
  { id: 'history', label: 'History', shortLabel: 'History', icon: LuHistory },
  { id: 'how-it-works', label: 'How It Works', shortLabel: 'How', icon: LuCircleHelp },
]

const EXTRA_LABELS = {
  terms: 'Terms of Use',
  privacy: 'Privacy Policy',
}

export function getNavLabel(screenId) {
  return NAV_ITEMS.find((item) => item.id === screenId)?.label || EXTRA_LABELS[screenId] || ''
}
