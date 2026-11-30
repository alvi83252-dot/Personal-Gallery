import test from 'node:test'
import assert from 'node:assert/strict'
import { applyWeatherToSky, describeWeather, getSeason, normalizeWeather, SEASON_LABELS } from '../src/services/weather.js'

test('weather codes map to readable conditions', () => {
  assert.equal(describeWeather(0).label, 'Clear sky')
  assert.equal(describeWeather(0).kind, 'clear')
  assert.equal(describeWeather(3).kind, 'overcast')
  assert.equal(describeWeather(45).kind, 'fog')
  assert.equal(describeWeather(63).kind, 'rain')
  assert.equal(describeWeather(75).kind, 'snow')
  assert.equal(describeWeather(95).kind, 'storm')
  assert.equal(describeWeather(undefined).label, 'Clear sky')
})

test('season follows the month and hemisphere', () => {
  assert.equal(getSeason(new Date(2026, 0, 15), 46.6), 'winter')
  assert.equal(getSeason(new Date(2026, 3, 15), 46.6), 'spring')
  assert.equal(getSeason(new Date(2026, 6, 15), 46.6), 'summer')
  assert.equal(getSeason(new Date(2026, 9, 15), 46.6), 'autumn')
  assert.equal(getSeason(new Date(2026, 0, 15), -33.9), 'summer')
  assert.equal(getSeason(new Date(2026, 6, 15), -33.9), 'winter')
  assert.deepEqual(Object.keys(SEASON_LABELS).sort(), ['autumn', 'spring', 'summer', 'winter'])
})

test('an Open-Meteo observation is normalised for the scene', () => {
  const weather = normalizeWeather({
    current: {
      time: '2026-11-30T20:00',
      temperature_2m: 4.2,
      weather_code: 61,
      cloud_cover: 82,
      precipitation: 0.6,
      wind_speed_10m: 17,
      is_day: 0,
    },
  }, { latitude: 46.6, longitude: 22.3 })
  assert.equal(weather.label, 'Rain')
  assert.equal(weather.kind, 'rain')
  assert.equal(weather.temperature, 4.2)
  assert.equal(weather.cloudCover, 0.82)
  assert.equal(weather.isDay, false)
  assert.equal(weather.latitude, 46.6)
  assert.ok(weather.fetchedAt > 0)
  assert.equal(normalizeWeather({}), null)
})

test('weather dims a live sky without touching a fixed preset', () => {
  const live = { automatic: true, sunIntensity: 2, ambient: 1, hemiIntensity: 1, fogNear: 30, fogFar: 100, environment: 1 }
  const overcast = { kind: 'overcast', cloudCover: 1 }
  const adjusted = applyWeatherToSky(live, overcast)
  assert.ok(adjusted.sunIntensity < live.sunIntensity)
  assert.ok(adjusted.ambient > live.ambient)
  assert.equal(adjusted.weather, overcast)

  const fixed = { ...live, automatic: false }
  assert.equal(applyWeatherToSky(fixed, overcast), fixed)
  assert.equal(applyWeatherToSky(live, null), live)
})
