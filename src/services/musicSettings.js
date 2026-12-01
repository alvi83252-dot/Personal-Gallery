export const MUSIC_STORAGE_KEY = 'vms.music.v1'
export const MUSIC_DEFAULTS = {
  volume: 0.42,
  enabled: false,
  trackName: '',
  loop: true,
  /* When a streamed preview ends, play a random track from recent searches. */
  autoplay: true,
  source: 'file',
  streamUrl: '',
  artist: '',
  artwork: '',
}

const httpsUrl = (value) => typeof value === 'string' && value.startsWith('https://') ? value.slice(0, 900) : ''

export function normalizeMusicSettings(input = {}) {
  const volume = Number(input?.volume)
  const source = input?.source === 'stream' && httpsUrl(input?.streamUrl) ? 'stream' : 'file'
  return {
    volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : MUSIC_DEFAULTS.volume,
    enabled: Boolean(input?.enabled),
    trackName: typeof input?.trackName === 'string' ? input.trackName.slice(0, 120) : '',
    loop: input?.loop === undefined ? MUSIC_DEFAULTS.loop : Boolean(input.loop),
    autoplay: input?.autoplay === undefined ? MUSIC_DEFAULTS.autoplay : Boolean(input.autoplay),
    source,
    streamUrl: source === 'stream' ? httpsUrl(input.streamUrl) : '',
    artist: typeof input?.artist === 'string' ? input.artist.slice(0, 120) : '',
    artwork: httpsUrl(input?.artwork),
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
