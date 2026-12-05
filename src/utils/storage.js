// storage.js - Utility functions for managing localStorage persistence of crates, liked tracks, gem tracks, and history. Provides functions to read/write structured data with error handling and default fallbacks. Also includes a helper to build history entries with unique IDs and timestamps.

const STORAGE_KEYS = {
  crates: 'crate-digger/crates/v1',
  likedTrackIds: 'crate-digger/liked-track-ids/v1',
  gemTrackIds: 'crate-digger/gem-track-ids/v1',
  history: 'crate-digger/history/v1',
}

function readStorageValue(key, fallbackValue) {
  try {
    const rawValue = window.localStorage.getItem(key)
    if (!rawValue) {
      return fallbackValue
    }

    return JSON.parse(rawValue)
  } catch {
    return fallbackValue
  }
}

function writeStorageValue(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore quota/serialization issues for now; app stays usable without persistence.
  }
}

export function getStoredCrates(defaultCrates) {
  const storedCrates = readStorageValue(STORAGE_KEYS.crates, null)
  if (!storedCrates || !Array.isArray(storedCrates) || storedCrates.length === 0) {
    return defaultCrates
  }

  const defaultIds = new Set(defaultCrates.map((crate) => crate.id))
  const mergedDefaultCrates = defaultCrates.map((crate) => {
    const found = storedCrates.find((item) => item.id === crate.id)
    return {
      ...crate,
      name: String(found?.name || crate.name),
      description: String(found?.description || crate.description),
      trackIds: Array.isArray(found?.trackIds) ? found.trackIds : [],
    }
  })

  const customCrates = storedCrates
    .filter((crate) => crate?.id && !defaultIds.has(crate.id))
    .map((crate) => ({
      id: String(crate.id),
      name: String(crate.name || 'Untitled Playlist'),
      description: String(crate.description || 'Custom playlist'),
      trackIds: Array.isArray(crate.trackIds)
        ? [...new Set(crate.trackIds.map((trackId) => String(trackId)).filter(Boolean))]
        : [],
    }))

  return [...mergedDefaultCrates, ...customCrates]
}

export function saveCrates(crates) {
  writeStorageValue(STORAGE_KEYS.crates, crates)
}

export function getLikedTrackIds() {
  const likedTrackIds = readStorageValue(STORAGE_KEYS.likedTrackIds, [])
  return Array.isArray(likedTrackIds) ? likedTrackIds : []
}

export function saveLikedTrackIds(trackIds) {
  writeStorageValue(STORAGE_KEYS.likedTrackIds, trackIds)
}

export function getGemTrackIds() {
  const gemTrackIds = readStorageValue(STORAGE_KEYS.gemTrackIds, [])
  return Array.isArray(gemTrackIds) ? gemTrackIds : []
}

export function saveGemTrackIds(trackIds) {
  writeStorageValue(STORAGE_KEYS.gemTrackIds, trackIds)
}

// History is pruned to the last 30 days, in line with the YouTube API
// Services limit on keeping API Data without refreshing it.
export const HISTORY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000

export function pruneHistory(history, now = Date.now()) {
  if (!Array.isArray(history)) {
    return []
  }

  return history.filter((entry) => {
    const timestamp = Date.parse(entry?.at)
    return Number.isFinite(timestamp) && timestamp <= now && now - timestamp < HISTORY_RETENTION_MS
  })
}

export function getHistory() {
  return pruneHistory(readStorageValue(STORAGE_KEYS.history, []))
}

export function saveHistory(history) {
  writeStorageValue(STORAGE_KEYS.history, pruneHistory(history))
}

export function buildHistoryEntry(trackId, action) {
  return {
    id: `${Date.now()}-${Math.random().toString(16).slice(2, 9)}`,
    trackId,
    action,
    at: new Date().toISOString(),
  }
}

// Prefixes of every key Crates writes to localStorage / sessionStorage.
const LOCAL_DATA_KEY_PREFIXES = ['crate-digger/', 'crateDigger.', 'music-ui-theme-mode']

// Removes everything Crates has stored in this browser.
export function clearAllLocalData() {
  const stores = []

  try {
    stores.push(window.localStorage)
  } catch {
    // Storage unavailable.
  }

  try {
    stores.push(window.sessionStorage)
  } catch {
    // Storage unavailable.
  }

  stores.forEach((store) => {
    try {
      const keys = []

      for (let index = 0; index < store.length; index += 1) {
        const key = store.key(index)

        if (key && LOCAL_DATA_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
          keys.push(key)
        }
      }

      keys.forEach((key) => store.removeItem(key))
    } catch {
      // Ignore storage access failures.
    }
  })
}
