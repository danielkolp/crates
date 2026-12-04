import {
  BsClockHistory,
  BsCollectionPlay,
  BsCompass,
  BsGem,
  BsHeart,
  BsQuestionCircle,
  BsStack,
} from 'react-icons/bs'

// Single source of truth for app navigation (sidebar, top bar, mobile tab bar).
export const NAV_ITEMS = [
  { id: 'digger', label: 'Discover', shortLabel: 'Discover', icon: BsCompass },
  { id: 'swipe', label: 'Swipe Mode', shortLabel: 'Swipe', icon: BsStack },
  { id: 'crates', label: 'Playlists', shortLabel: 'Playlists', icon: BsCollectionPlay },
  { id: 'liked', label: 'Liked', shortLabel: 'Liked', icon: BsHeart },
  { id: 'gems', label: 'Gems', shortLabel: 'Gems', icon: BsGem, isGem: true },
  { id: 'history', label: 'History', shortLabel: 'History', icon: BsClockHistory },
  { id: 'how-it-works', label: 'How It Works', shortLabel: 'How', icon: BsQuestionCircle },
]

const EXTRA_LABELS = {
  terms: 'Terms of Use',
  privacy: 'Privacy Policy',
}

export function getNavLabel(screenId) {
  return NAV_ITEMS.find((item) => item.id === screenId)?.label || EXTRA_LABELS[screenId] || ''
}
