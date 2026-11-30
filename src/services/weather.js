import { VIEWPOINT } from '../data/viewpoint.js'

/* ---------------------------------------------------------------------------
 * Live outside conditions.
 *
 * The mall already follows the device clock and, when shared, the visitor's
 * coordinates. This module adds the rest of the real world: a cached Open-Meteo
 * observation (no API key, no account), the current season from the date and
 * hemisphere, and a weather pass that dims the sun, thickens the fog and feeds
 * the rain/snow layer. Everything degrades to null when the device is offline,
 * so the sky keeps working with its clock-only fallback.
 * ------------------------------------------------------------------------- */

export const WEATHER_CACHE_KEY = 'vms.weather.v1'
export const WEATHER_TTL_MS = 15 * 60 * 1000
export const WEATHER_FALLBACK_LOCATION = { latitude: VIEWPOINT.latitude, longitude: VIEWPOINT.longitude }

const SEASONS = ['winter', 'spring', 'summer', 'autumn']
const NORTHERN_SEASONS = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter']

export function describeWeather(code) {
  const value = Number.isFinite(Number(code)) ? Number(code) : 0
  if (value === 0) return { label: 'Clear sky', kind: 'clear' }
  if (value <= 2) return { label: 'Mostly clear', kind: 'cloudy' }
  if (value === 3) return { label: 'Overcast', kind: 'overcast' }
  if (value === 45 || value === 48) return { label: 'Fog', kind: 'fog' }
  if (value >= 51 && value <= 57) return { label: 'Drizzle', kind: 'rain' }
  if (value >= 61 && value <= 67) return { label: 'Rain', kind: 'rain' }
  if (value >= 71 && value <= 77) return { label: 'Snow', kind: 'snow' }
  if (value >= 80 && value <= 82) return { label: 'Showers', kind: 'rain' }
  if (value === 85 || value === 86) return { label: 'Snow showers', kind: 'snow' }
  if (value >= 95) return { label: 'Thunderstorm', kind: 'storm' }
  return { label: 'Fair', kind: 'cloudy' }
}

/** Meteorological season for the date, flipped below the equator. */
export function getSeason(date = new Date(), latitude = null) {
  const month = date.getMonth()
  const north = NORTHERN_SEASONS[month]
  if (latitude !== null && Number(latitude) < 0) {
    /* Southern hemisphere: half a year out of phase. */
    return SEASONS[(SEASONS.indexOf(north) + 2) % 4]
  }
  return north
}

export const SEASON_LABELS = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' }

const finite = (value) => (Number.isFinite(Number(value)) ? Number(value) : null)

/** Normalise an Open-Meteo `current` payload into the shape the scene uses. */
export function normalizeWeather(payload, location = null) {
  const current = payload?.current
  if (!current) return null
  const code = finite(current.weather_code)
  const description = describeWeather(code)
  return {
    temperature: finite(current.temperature_2m),
    code,
    label: description.label,
    kind: description.kind,
    cloudCover: Math.max(0, Math.min(1, (finite(current.cloud_cover) ?? 0) / 100)),
    precipitation: finite(current.precipitation) ?? 0,
    windSpeed: finite(current.wind_speed_10m) ?? 0,
    isDay: current.is_day === 1,
    observedAt: current.time || null,
    fetchedAt: Date.now(),
    latitude: location?.latitude ?? null,
    longitude: location?.longitude ?? null,
  }
}

const sameSpot = (a, b) => Boolean(a && b)
  && Math.abs(a.latitude - b.latitude) < 0.3
  && Math.abs(a.longitude - b.longitude) < 0.3

export function loadWeatherCache(location = null) {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(WEATHER_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || !parsed.label || !Number.isFinite(parsed.fetchedAt)) return null
    if (location && !sameSpot(parsed, location)) return null
    return parsed
  } catch {
    return null
  }
}

function saveWeatherCache(weather) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(weather))
  } catch {
    // Optional cache; the session keeps the in-memory value.
  }
}

const endpoint = ({ latitude, longitude }) => 'https://api.open-meteo.com/v1/forecast'
  + `?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}`
  + '&current=temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m,is_day'
  + '&timezone=auto'

/**
 * Fetch a fresh observation. Never throws: offline, blocked or slow networks
 * simply return null and the scene keeps its clock-driven sky.
 */
export async function fetchWeather(location, { fetchImpl = globalThis.fetch, timeoutMs = 7000 } = {}) {
  if (!location || !Number.isFinite(Number(location.latitude)) || !Number.isFinite(Number(location.longitude))) return null
  if (typeof fetchImpl !== 'function') return null
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetchImpl(endpoint(location), { signal: controller?.signal, headers: { Accept: 'application/json' } })
    if (!response?.ok) return null
    const payload = await response.json()
    const weather = normalizeWeather(payload, location)
    if (weather) saveWeatherCache(weather)
    return weather
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Cached-first read, with an optional forced refresh. */
export async function getWeather(location, { force = false, fetchImpl, timeoutMs } = {}) {
  const cache = loadWeatherCache(location)
  if (!force && cache && Date.now() - cache.fetchedAt < WEATHER_TTL_MS) return cache
  const fresh = await fetchWeather(location, { fetchImpl, timeoutMs })
  return fresh || cache
}

/**
 * Fold a real observation into the sky preset. Only the automatic "Live" mode
 * is adjusted; a project pinned to Golden hour or Night stays exactly as set.
 */
export function applyWeatherToSky(sky, weather) {
  if (!sky || !weather || !sky.automatic) return sky
  const cloud = Math.max(0, Math.min(1, weather.cloudCover ?? 0))
  const storm = weather.kind === 'storm'
  const snow = weather.kind === 'snow'
  const wet = weather.kind === 'rain' || storm
  const dim = Math.min(0.92, cloud * 0.7 + (storm ? 0.18 : 0) + (wet ? 0.06 : 0))
  return {
    ...sky,
    sunIntensity: sky.sunIntensity * (1 - dim),
    ambient: sky.ambient * (1 + cloud * 0.26 + (wet ? 0.1 : 0)),
    hemiIntensity: sky.hemiIntensity * (1 + cloud * 0.18),
    fogNear: Math.max(12, sky.fogNear * (1 - cloud * 0.4 - (wet ? 0.12 : 0))),
    fogFar: Math.max(42, sky.fogFar * (1 - cloud * 0.3 - (wet ? 0.14 : 0))),
    environment: sky.environment * (1 - cloud * 0.45),
    weather,
    seasonSnow: snow,
  }
}
