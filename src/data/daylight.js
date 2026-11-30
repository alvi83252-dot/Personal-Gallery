/* ---------------------------------------------------------------------------
 * Outside light.
 *
 * The mall follows the real sky by default: the device clock decides the phase
 * and, if the user shares a location, sunrise/sunset are computed for that
 * latitude so "night" lines up with the actual evening outside. Every phase is
 * also available as a manual override for the project.
 * ------------------------------------------------------------------------- */

export const SKY_MODES = [
  { id: 'auto', name: 'Live' },
  { id: 'dawn', name: 'Dawn' },
  { id: 'day', name: 'Daylight' },
  { id: 'golden', name: 'Golden hour' },
  { id: 'dusk', name: 'Dusk' },
  { id: 'night', name: 'Night' },
]

export const SKY_PRESETS = {
  dawn: {
    name: 'Dawn',
    background: '#8ea9c2',
    fogColor: '#9db0c2',
    fogNear: 34,
    fogFar: 100,
    ambient: 0.78,
    ambientColor: '#ffdcc4',
    hemiSky: '#ffd9c3',
    hemiGround: '#5c5a50',
    hemiIntensity: 0.72,
    sunColor: '#ffd4b3',
    sunIntensity: 1.15,
    sunPosition: [-16, 12, -18],
    environment: 1,
    skyTop: '#5b7dab',
    skyHorizon: '#f5c8ad',
    ground: '#b3ada0',
    stars: 0.08,
    windowLit: 0.35,
    lampIntensity: 0.45,
  },
  day: {
    name: 'Daylight',
    background: '#bccfd2',
    fogColor: '#c3d2d0',
    fogNear: 32,
    fogFar: 98,
    ambient: 1.05,
    ambientColor: '#fff3e0',
    hemiSky: '#fdf1dd',
    hemiGround: '#6b6858',
    hemiIntensity: 0.9,
    sunColor: '#fff4df',
    sunIntensity: 2.1,
    sunPosition: [8, 26, 12],
    environment: 1,
    skyTop: '#79aed6',
    skyHorizon: '#e2ece8',
    ground: '#bcb5a5',
    stars: 0,
    windowLit: 0.1,
    lampIntensity: 0,
  },
  golden: {
    name: 'Golden hour',
    background: '#dcb99c',
    fogColor: '#d9bb9f',
    fogNear: 30,
    fogFar: 96,
    ambient: 0.86,
    ambientColor: '#ffd7ad',
    hemiSky: '#ffcf9c',
    hemiGround: '#5f5447',
    hemiIntensity: 0.78,
    sunColor: '#ffbf85',
    sunIntensity: 1.7,
    sunPosition: [-18, 8, 10],
    environment: 1,
    skyTop: '#6d82a8',
    skyHorizon: '#f6b481',
    ground: '#b8a68f',
    stars: 0.05,
    windowLit: 0.5,
    lampIntensity: 0.55,
  },
  dusk: {
    name: 'Dusk',
    background: '#4d5a76',
    fogColor: '#565f79',
    fogNear: 28,
    fogFar: 90,
    ambient: 0.52,
    ambientColor: '#b8c4dd',
    hemiSky: '#4b5f86',
    hemiGround: '#26241f',
    hemiIntensity: 0.55,
    sunColor: '#ffab73',
    sunIntensity: 0.75,
    sunPosition: [-12, 6, 14],
    environment: 0,
    skyTop: '#243255',
    skyHorizon: '#d67f57',
    ground: '#5f5a51',
    stars: 0.35,
    windowLit: 0.75,
    lampIntensity: 1,
  },
  night: {
    name: 'Night',
    background: '#0b1220',
    fogColor: '#101928',
    fogNear: 26,
    fogFar: 84,
    ambient: 0.5,
    ambientColor: '#9db4d6',
    hemiSky: '#1e2c44',
    hemiGround: '#0c0f0e',
    hemiIntensity: 0.5,
    sunColor: '#a7c0e6',
    sunIntensity: 0.5,
    sunPosition: [-10, 22, -14],
    environment: 0,
    skyTop: '#050912',
    skyHorizon: '#152238',
    ground: '#3b3f42',
    stars: 1,
    windowLit: 0.85,
    lampIntensity: 1.2,
  },
}

const RAD = Math.PI / 180

/**
 * Sunrise, sunset and solar noon as local clock hours (simplified NOAA model).
 * Returns `polarNight` or `midnightSun` when the sun never rises or never sets.
 */
export function getSunTimes(latitude, longitude, date = new Date()) {
  const start = new Date(date.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((date - start) / 86400000)
  const season = RAD * (360 / 365) * (dayOfYear - 81)
  const declination = -23.44 * Math.cos(RAD * (360 / 365) * (dayOfYear + 10))
  const cosHourAngle = -Math.tan(latitude * RAD) * Math.tan(declination * RAD)
  const timezoneOffset = -date.getTimezoneOffset() / 60
  const equationOfTime = 9.87 * Math.sin(2 * season) - 7.53 * Math.cos(season) - 1.5 * Math.sin(season)
  const solarNoon = 12 - longitude / 15 + timezoneOffset - equationOfTime / 60
  if (cosHourAngle >= 1) return { polarNight: true, midnightSun: false, sunrise: null, sunset: null, solarNoon }
  if (cosHourAngle <= -1) return { polarNight: false, midnightSun: true, sunrise: null, sunset: null, solarNoon }
  const hourAngle = Math.acos(cosHourAngle) / RAD / 15
  return {
    polarNight: false,
    midnightSun: false,
    sunrise: solarNoon - hourAngle,
    sunset: solarNoon + hourAngle,
    solarNoon,
  }
}

/** Which part of the day it is: at the location when known, otherwise the clock. */
export function getSkyPhase(date = new Date(), location = null) {
  const hour = date.getHours() + date.getMinutes() / 60
  if (location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude)) {
    const times = getSunTimes(location.latitude, location.longitude, date)
    if (times.polarNight) return 'night'
    if (times.midnightSun) return 'day'
    if (hour < times.sunrise - 0.9 || hour > times.sunset + 0.9) return 'night'
    if (hour < times.sunrise) return 'dawn'
    if (hour < times.sunrise + 1.5) return 'golden'
    if (hour < times.sunset - 1.5) return 'day'
    if (hour <= times.sunset) return 'golden'
    return 'dusk'
  }
  if (hour < 5 || hour >= 21) return 'night'
  if (hour < 7) return 'dawn'
  if (hour < 9) return 'golden'
  if (hour < 17) return 'day'
  if (hour < 19.5) return 'golden'
  return 'dusk'
}

export function getSkyState(mode = 'auto', date = new Date(), location = null) {
  const automatic = !SKY_PRESETS[mode]
  const phase = automatic ? getSkyPhase(date, location) : mode
  const preset = SKY_PRESETS[phase] || SKY_PRESETS.day
  const sunTimes = location && Number.isFinite(location.latitude) && Number.isFinite(location.longitude)
    ? getSunTimes(location.latitude, location.longitude, date)
    : null
  return { ...preset, phase, automatic, sunTimes }
}

export function formatSunTime(hours) {
  if (!Number.isFinite(hours)) return '—'
  const normalized = ((hours % 24) + 24) % 24
  let whole = Math.floor(normalized)
  let minutes = Math.round((normalized - whole) * 60)
  if (minutes === 60) {
    minutes = 0
    whole = (whole + 1) % 24
  }
  return `${String(whole).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

const LOCATION_KEY = 'vms.sky.location.v1'

export function loadSkyLocation() {
  try {
    const raw = window.localStorage.getItem(LOCATION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Number.isFinite(parsed?.latitude) && Number.isFinite(parsed?.longitude) ? parsed : null
  } catch {
    return null
  }
}

export function saveSkyLocation(location) {
  try {
    if (location) window.localStorage.setItem(LOCATION_KEY, JSON.stringify({ latitude: location.latitude, longitude: location.longitude }))
    else window.localStorage.removeItem(LOCATION_KEY)
  } catch {
    // Private browsing can block storage; the sky simply falls back to the clock.
  }
}
