/* ---------------------------------------------------------------------------
 * What this device has listened to.
 *
 * Only the words the visitor typed into the music search and the artists they
 * actually played are kept, on this device, capped and de-duplicated. That is
 * enough to pick a sensible next track without a profile, an account or a
 * recommendation service: the next preview is searched for one of those
 * interests and chosen at random from the results.
 * ------------------------------------------------------------------------- */

export const MUSIC_TASTE_KEY = 'vms.music.taste.v1'
const MAX_ENTRIES = 12

export const EMPTY_TASTE = { terms: [], artists: [] }

const clean = (value) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, 60) : '')

const dedupe = (values) => {
  const seen = new Set()
  const list = []
  values.forEach((value) => {
    const key = value.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    list.push(value)
  })
  return list
}

export function normalizeTaste(input) {
  if (!input || typeof input !== 'object') return { ...EMPTY_TASTE }
  return {
    terms: dedupe((Array.isArray(input.terms) ? input.terms : []).map(clean).filter(Boolean)).slice(0, MAX_ENTRIES),
    artists: dedupe((Array.isArray(input.artists) ? input.artists : []).map(clean).filter(Boolean)).slice(0, MAX_ENTRIES),
  }
}

export function loadTaste(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(MUSIC_TASTE_KEY)
    return raw ? normalizeTaste(JSON.parse(raw)) : { ...EMPTY_TASTE }
  } catch {
    return { ...EMPTY_TASTE }
  }
}

export function saveTaste(taste, storage = globalThis.localStorage) {
  const normalized = normalizeTaste(taste)
  try {
    storage?.setItem(MUSIC_TASTE_KEY, JSON.stringify(normalized))
  } catch {
    // Private browsing can refuse storage; this session still remembers.
  }
  return normalized
}

/* Newest first, so a fresh interest outranks an old one. */
const promote = (list, value) => [value, ...list.filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(0, MAX_ENTRIES)

export function rememberTerm(taste, term) {
  const current = normalizeTaste(taste)
  const value = clean(term)
  if (value.length < 2) return current
  return { ...current, terms: promote(current.terms, value) }
}

export function rememberArtist(taste, artist) {
  const current = normalizeTaste(taste)
  const value = clean(artist)
  if (!value || /^unknown/i.test(value)) return current
  return { ...current, artists: promote(current.artists, value) }
}

export function recordSearchTerm(term, storage = globalThis.localStorage) {
  return saveTaste(rememberTerm(loadTaste(storage), term), storage)
}

export function recordArtist(artist, storage = globalThis.localStorage) {
  return saveTaste(rememberArtist(loadTaste(storage), artist), storage)
}

/**
 * Search terms worth trying next, most relevant first: the artist being played
 * comes first because it is closest to it, then a shuffled mix of remembered
 * artists and searches. Shuffling is what makes the next song a random one
 * instead of always the newest interest.
 */
export function tasteQueries(taste, { currentArtist = '', limit = 4 } = {}) {
  const current = normalizeTaste(taste)
  const seed = clean(currentArtist)
  const pool = dedupe([...current.artists, ...current.terms])
    .filter((item) => !seed || item.toLowerCase() !== seed.toLowerCase())
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    const value = pool[index]
    pool[index] = pool[swap]
    pool[swap] = value
  }
  const queries = seed ? [seed, ...pool] : pool
  return queries.slice(0, Math.max(1, limit))
}

/** A random track from a result list, never the one already playing. */
export function pickNextTrack(results, currentId = '') {
  const pool = (Array.isArray(results) ? results : []).filter((item) => item?.preview && item.id !== currentId)
  if (!pool.length) return null
  return pool[Math.floor(Math.random() * pool.length)]
}
