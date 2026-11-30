export const MUSIC_STORAGE_KEY = 'vms.music.v1'
export const MUSIC_DEFAULTS = { volume: 0.42, enabled: false, trackName: '', loop: true }

export function normalizeMusicSettings(input = {}) {
  const volume = Number(input?.volume)
  return {
    volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : MUSIC_DEFAULTS.volume,
    enabled: Boolean(input?.enabled),
    trackName: typeof input?.trackName === 'string' ? input.trackName.slice(0, 120) : '',
    loop: input?.loop === undefined ? MUSIC_DEFAULTS.loop : Boolean(input.loop),
  }
}

export function loadMusicSettings(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(MUSIC_STORAGE_KEY)
    return raw ? normalizeMusicSettings(JSON.parse(raw)) : { ...MUSIC_DEFAULTS }
  } catch {
    return { ...MUSIC_DEFAULTS }
  }
}

export function saveMusicSettings(settings, storage = globalThis.localStorage) {
  const normalized = normalizeMusicSettings(settings)
  try {
    storage?.setItem(MUSIC_STORAGE_KEY, JSON.stringify(normalized))
  } catch {
    // The current session keeps the choice even if storage is blocked.
  }
  return normalized
}
