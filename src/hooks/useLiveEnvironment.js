import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getSeason, getWeather, loadWeatherCache, WEATHER_FALLBACK_LOCATION, WEATHER_TTL_MS } from '../services/weather.js'

/* Live outside conditions for the mall: real coordinates when shared, the
 * mall's own Finiș coordinates otherwise, the current season, and a cached
 * Open-Meteo observation refreshed every fifteen minutes. Offline simply means
 * no weather layer; nothing throws and nothing blocks the 3D view. */
export default function useLiveEnvironment(location = null, fallbackLocation = WEATHER_FALLBACK_LOCATION) {
  const fallback = location || fallbackLocation || WEATHER_FALLBACK_LOCATION
  const latitude = Number(fallback.latitude)
  const longitude = Number(fallback.longitude)
  const [weather, setWeather] = useState(() => loadWeatherCache(fallback))
  const [status, setStatus] = useState(weather ? 'ready' : 'idle')
  const [season, setSeason] = useState(() => getSeason(new Date(), latitude))
  const alive = useRef(true)
  const clock = useRef(0)

  const refresh = useCallback(async (force = false) => {
    setStatus((current) => current === 'loading' ? current : 'loading')
    const next = await getWeather({ latitude, longitude }, { force })
    if (!alive.current) return
    if (next) {
      setWeather(next)
      setStatus('ready')
    } else {
      setStatus('unavailable')
    }
  }, [latitude, longitude])

  useEffect(() => {
    alive.current = true
    clock.current = 0
    const cached = loadWeatherCache({ latitude, longitude })
    if (cached) {
      setWeather(cached)
      setStatus('ready')
    }
    if (!cached || Date.now() - cached.fetchedAt > WEATHER_TTL_MS) refresh()
    else setStatus('ready')
    return () => { alive.current = false }
  }, [latitude, longitude, refresh])

  /* One refresh timer per session: the observation is cached, so this is a
   * single small request every quarter of an hour while the tab is open. */
  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      refresh()
    }, WEATHER_TTL_MS)
    return () => clearInterval(timer)
  }, [refresh])

  useEffect(() => {
    const update = () => setSeason(getSeason(new Date(), latitude))
    const timer = setInterval(update, 60 * 60 * 1000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [latitude])

  const weatherForScene = useMemo(() => (weather ? weather : null), [weather])

  return {
    weather: weatherForScene,
    season,
    status,
    refresh,
    usingFallback: !location,
    location: fallback,
  }
}
