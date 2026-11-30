/* ---------------------------------------------------------------------------
 * Worldwide music search.
 *
 * Two keyless, public catalogues are tried in order: Deezer (global search with
 * 30-second MP3 previews and cover art) and Apple's iTunes Search API as a
 * fallback. Nothing is downloaded into the project: the preview streams from
 * the provider and the chosen track's metadata is remembered locally, so the
 * soundtrack survives a refresh without shipping copyrighted audio.
 * ------------------------------------------------------------------------- */

const DEEZER_ENDPOINT = 'https://api.deezer.com/search'
const ITUNES_ENDPOINT = 'https://itunes.apple.com/search'
const RESULT_LIMIT = 10

const httpsUrl = (value) => typeof value === 'string' && value.startsWith('https://') ? value : ''
const text = (value, fallback = '') => typeof value === 'string' && value.trim() ? value.trim().slice(0, 120) : fallback
const seconds = (value) => Number.isFinite(Number(value)) && Number(value) > 0 ? Math.round(Number(value)) : null

export function normalizeDeezerResults(payload) {
  if (!Array.isArray(payload?.data)) return []
  return payload.data.map((item) => ({
    id: `deezer-${item?.id}`,
    title: text(item?.title, 'Unknown track'),
    artist: text(item?.artist?.name, 'Unknown artist'),
    album: text(item?.album?.title),
    artwork: httpsUrl(item?.album?.cover_medium || item?.album?.cover_small),
    preview: httpsUrl(item?.preview),
    duration: seconds(item?.duration),
    provider: 'Deezer',
  })).filter((item) => item.preview).slice(0, RESULT_LIMIT)
}

export function normalizeItunesResults(payload) {
  if (!Array.isArray(payload?.results)) return []
  return payload.results.map((item) => ({
    id: `itunes-${item?.trackId}`,
    title: text(item?.trackName, 'Unknown track'),
    artist: text(item?.artistName, 'Unknown artist'),
    album: text(item?.collectionName),
    artwork: httpsUrl(String(item?.artworkUrl100 || '').replace('100x100bb', '200x200bb')),
    preview: httpsUrl(item?.previewUrl),
    duration: seconds(item?.trackTimeMillis ? item.trackTimeMillis / 1000 : null),
    provider: 'iTunes',
  })).filter((item) => item.preview).slice(0, RESULT_LIMIT)
}

/**
 * Search both catalogues, preferring Deezer. Returns an empty list for a short
 * query, an offline device or an aborted request, so the UI never has to catch.
 */
export async function searchMusic(query, { signal, fetchImpl = globalThis.fetch, timeoutMs = 6500 } = {}) {
  const term = String(query || '').trim()
  if (term.length < 2 || typeof fetchImpl !== 'function') return []
  const timeoutController = typeof AbortController === 'function' ? new AbortController() : null
  const timer = timeoutController ? setTimeout(() => timeoutController.abort(), timeoutMs) : null
  const combined = signal || timeoutController?.signal
  const request = async (url, normalize) => {
    const response = await fetchImpl(url, { signal: combined, headers: { Accept: 'application/json' } })
    if (!response?.ok) throw new Error(`Search failed with ${response?.status}`)
    return normalize(await response.json())
  }
  try {
    const deezer = await request(`${DEEZER_ENDPOINT}?q=${encodeURIComponent(term)}&limit=${RESULT_LIMIT}`, normalizeDeezerResults)
    if (deezer.length) return deezer
  } catch {
    if (signal?.aborted || timeoutController?.signal.aborted) return []
  }
  try {
    return await request(`${ITUNES_ENDPOINT}?term=${encodeURIComponent(term)}&media=music&entity=song&limit=${RESULT_LIMIT}`, normalizeItunesResults)
  } catch {
    return []
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/* ---------------------------------------------------------------------------
 * JSONP transport. Deezer and iTunes both expose a callback endpoint, which
 * sidesteps a browser CORS block without a proxy or an API key. Used only when
 * the JSON fetch returns nothing. Nothing sensitive is sent, only the query.
 * ------------------------------------------------------------------------- */
function jsonp(url, callbackParam = 'callback', timeoutMs = 7000) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(null)
      return
    }
    const name = `vmsMusic${Date.now()}${Math.floor(Math.random() * 100000)}`
    const script = document.createElement('script')
    let settled = false
    const finish = (payload) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      try { delete window[name] } catch { window[name] = undefined }
      script.remove()
      resolve(payload)
    }
    const timer = window.setTimeout(() => finish(null), timeoutMs)
    window[name] = finish
    script.async = true
    script.onerror = () => finish(null)
    script.src = `${url}${url.includes('?') ? '&' : '?'}${callbackParam}=${name}`
    document.head.appendChild(script)
  })
}

export async function searchMusicJsonp(query) {
  const term = String(query || '').trim()
  if (term.length < 2) return []
  const deezer = await jsonp(`${DEEZER_ENDPOINT}?q=${encodeURIComponent(term)}&limit=${RESULT_LIMIT}&output=jsonp`)
  const deezerResults = deezer ? normalizeDeezerResults(deezer) : []
  if (deezerResults.length) return deezerResults
  const itunes = await jsonp(`${ITUNES_ENDPOINT}?term=${encodeURIComponent(term)}&media=music&entity=song&limit=${RESULT_LIMIT}`)
  return itunes ? normalizeItunesResults(itunes) : []
}
