import { normalizeSlot } from '../features/scheduling/shelfSlots.js'

/* A tiny on-device profile of how this user schedules images. It is plain
 * counting, not a model: every add and every wallpaper choice nudges the
 * suggestion the studio offers next time. Nothing leaves the browser. */
const STORAGE_KEY = 'vms.assistant.profile.v1'
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function emptyProfile() {
  return { version: 1, adds: 0, shops: {}, aisles: {}, slots: {}, weekdays: {}, wallpapers: {} }
}

const bump = (record, key) => {
  if (key === undefined || key === null || key === '') return record
  return { ...record, [String(key)]: (record[String(key)] || 0) + 1 }
}

const topKey = (record) => {
  let best = null
  let bestCount = 0
  Object.entries(record || {}).forEach(([key, count]) => {
    if (count > bestCount) {
      best = key
      bestCount = count
    }
  })
  return best
}

export const localDateValue = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

export function learnFromSchedule(profile, { shopId, aisleNumber, slot, startDate }) {
  const base = { ...emptyProfile(), ...(profile || {}) }
  const day = new Date(`${startDate}T12:00:00`).getDay()
  return {
    ...base,
    adds: (base.adds || 0) + 1,
    shops: bump(base.shops, shopId),
    aisles: bump(base.aisles, aisleNumber),
    slots: bump(base.slots, normalizeSlot(slot)),
    weekdays: bump(base.weekdays, Number.isNaN(day) ? null : day),
  }
}

export function learnFromWallpaper(profile, wallpaperId) {
  const base = { ...emptyProfile(), ...(profile || {}) }
  return { ...base, wallpapers: bump(base.wallpapers, wallpaperId) }
}

export function nextDateForWeekday(weekday, today) {
  const base = new Date(`${today}T12:00:00`)
  if (Number.isNaN(base.getTime())) return today
  for (let offset = 0; offset < 7; offset += 1) {
    const candidate = new Date(base)
    candidate.setDate(base.getDate() + offset)
    if (candidate.getDay() === Number(weekday)) return localDateValue(candidate)
  }
  return today
}

/* Turns the profile into one concrete suggestion: the shop, aisle and panel
 * used most often, starting on the weekday the user usually schedules on. */
export function recommend(profile, { project, today }) {
  const shops = project?.shops || []
  if (!shops.length) return null
  const saved = { ...emptyProfile(), ...(profile || {}) }
  const shop = shops.find((item) => item.id === topKey(saved.shops)) || shops[0]
  const shopAisles = shop.aisles || []
  if (!shopAisles.length) return null
  const savedAisle = Number(topKey(saved.aisles))
  const aisle = shopAisles.find((item) => item.number === savedAisle) || shopAisles[0]
  const savedSlot = topKey(saved.slots)
  const slot = savedSlot === null ? null : normalizeSlot(savedSlot)
  const savedWeekday = topKey(saved.weekdays)
  const startDate = savedWeekday === null ? today : nextDateForWeekday(savedWeekday, today)
  const adds = saved.adds || 0
  const weekdayLabel = savedWeekday === null ? null : WEEKDAY_NAMES[Number(savedWeekday)]
  const reason = adds >= 2
    ? `Learned from the ${adds} images you added here — you usually use ${shop.name}, aisle ${String(aisle.number).padStart(2, '0')}${weekdayLabel ? `, starting on a ${weekdayLabel}` : ''}.`
    : 'A first guess from this mall’s layout. The studio learns your picks as you add images.'
  return {
    shopId: shop.id,
    shopName: shop.name,
    aisleNumber: aisle.number,
    shelfId: aisle.shelves?.[0]?.id || null,
    slot,
    startDate,
    weekday: savedWeekday === null ? null : Number(savedWeekday),
    confident: adds >= 2,
    reason,
  }
}

export function loadProfile() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return emptyProfile()
    const parsed = JSON.parse(raw)
    return { ...emptyProfile(), ...(parsed && typeof parsed === 'object' ? parsed : {}) }
  } catch {
    return emptyProfile()
  }
}

export function saveProfile(profile) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
  } catch {
    // Private browsing can block storage; suggestions simply stay at defaults.
  }
}
