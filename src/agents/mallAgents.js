import { normalizeSlot } from '../features/scheduling/shelfSlots.js'

/* ---------------------------------------------------------------------------
 * Mall agents.
 *
 * These are deterministic agents, not a language model. Each one reads the
 * sentence with plain parsing rules, resolves it against the real project
 * (shop / aisle / shelf / date / wallpaper), and returns a plan the editor
 * executes. That means it works offline, never invents a shelf, and can only
 * touch tools the studio already exposes.
 * ------------------------------------------------------------------------- */

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
}
const WEEKDAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

const isoDate = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

const monthIndex = (name) => {
  const value = String(name || '').slice(0, 3)
  return MONTHS.findIndex((month) => month.startsWith(value))
}

const cleanDate = (value) => new Date(`${value}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Understands “today”, “tomorrow”, “next week”, ISO dates, “5 June”, “June 5” and weekdays. */
export function parseDate(text, today) {
  const value = String(text || '').toLowerCase()
  const base = new Date(`${today}T12:00:00`)
  if (Number.isNaN(base.getTime())) return null
  const explicit = value.match(/\b20\d{2}-\d{2}-\d{2}\b/)
  if (explicit) return explicit[0]
  if (/\btoday\b/.test(value)) return isoDate(base)
  if (/\btomorrow\b/.test(value)) {
    const next = new Date(base)
    next.setDate(next.getDate() + 1)
    return isoDate(next)
  }
  if (/\bnext week\b/.test(value)) {
    const next = new Date(base)
    next.setDate(next.getDate() + 7)
    return isoDate(next)
  }
  const dayFirst = value.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})\b/)
  const monthFirst = value.match(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\b/)
  const dayMonth = dayFirst && monthIndex(dayFirst[2]) >= 0 ? { day: Number(dayFirst[1]), month: monthIndex(dayFirst[2]) } : null
  const monthDay = !dayMonth && monthFirst && monthIndex(monthFirst[1]) >= 0 ? { day: Number(monthFirst[2]), month: monthIndex(monthFirst[1]) } : null
  const parts = dayMonth || monthDay
  if (parts && parts.day >= 1 && parts.day <= 31) {
    const rollsOver = base.getMonth() > parts.month
    return isoDate(new Date(base.getFullYear() + (rollsOver ? 1 : 0), parts.month, parts.day))
  }
  const weekday = value.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/)
  if (weekday) {
    const target = WEEKDAY_NAMES.indexOf(weekday[1])
    for (let offset = 0; offset <= 7; offset += 1) {
      const candidate = new Date(base)
      candidate.setDate(base.getDate() + offset)
      if (candidate.getDay() === target) return isoDate(candidate)
    }
  }
  return null
}

const numberMatch = (text, keyword) => {
  const words = Object.keys(NUMBER_WORDS).join('|')
  const match = text.match(new RegExp(`\\b${keyword}\\s*(?:number\\s*)?(\\d{1,2}|${words})\\b`))
  if (!match) return null
  const value = Number(match[1]) || NUMBER_WORDS[match[1]]
  return value || null
}

export function findShop(project, text) {
  const shops = project?.shops || []
  const value = String(text || '').toLowerCase()
  let best = null
  let bestScore = 0
  shops.forEach((shop) => {
    const name = shop.name.toLowerCase()
    const tokens = name.split(/[^a-z]+/).filter((token) => token.length > 2)
    let score = value.includes(name) ? name.length + 10 : 0
    tokens.forEach((token) => { if (value.includes(token)) score += 2 })
    if (score > bestScore) {
      best = shop
      bestScore = score
    }
  })
  if (best) return best
  const number = numberMatch(value, 'shop')
  return number ? shops[number - 1] || null : null
}

/** Resolves a shelf from a sentence, falling back to the current selection. */
export function resolveLocation(project, text, fallbackShelfId) {
  const shops = project?.shops || []
  if (!shops.length) return null
  const value = String(text || '').toLowerCase()
  const aisleNumber = numberMatch(value, 'aisle')
  const shelfNumber = numberMatch(value, 'shelf')
  const panelNumber = numberMatch(value, 'panel')

  let fallback = null
  if (fallbackShelfId) {
    for (const shop of shops) {
      for (const aisle of shop.aisles || []) {
        const shelf = (aisle.shelves || []).find((item) => item.id === fallbackShelfId)
        if (shelf) fallback = { shop, aisle, shelf }
      }
    }
  }

  let shop = findShop(project, value)
  if (!shop) {
    shop = (aisleNumber && shops.find((item) => (item.aisles || []).some((aisle) => aisle.number === aisleNumber)))
      || fallback?.shop
      || shops[0]
  }
  const aisles = shop.aisles || []
  if (!aisles.length) return null
  const aisle = (aisleNumber && aisles.find((item) => item.number === aisleNumber))
    || (fallback?.shop.id === shop.id ? fallback.aisle : null)
    || aisles[0]
  const shelves = aisle.shelves || []
  if (!shelves.length) return null
  const shelf = (shelfNumber && shelves.find((item) => item.number === shelfNumber))
    || (fallback?.shop.id === shop.id && fallback.aisle.number === aisle.number ? fallback.shelf : null)
    || shelves[0]
  return {
    shop,
    aisle,
    shelf,
    slot: panelNumber ? normalizeSlot(panelNumber - 1) : null,
  }
}

export function findWallpaper(text, wallpapers = []) {
  const value = String(text || '').toLowerCase()
  let best = null
  let bestScore = 0
  wallpapers.forEach((wallpaper) => {
    const name = wallpaper.name.toLowerCase()
    const id = wallpaper.id.toLowerCase().replace(/-/g, ' ')
    const tokens = [...name.split(/\s+/), ...id.split(/\s+/)].filter((token) => token.length > 3)
    let score = value.includes(name) || value.includes(id) ? 12 : 0
    tokens.forEach((token) => { if (value.includes(token)) score += 2 })
    if (score > bestScore) {
      best = wallpaper
      bestScore = score
    }
  })
  return bestScore >= 2 ? best : null
}

const locationLabel = (location) => `${location.shop.name} · aisle ${String(location.aisle.number).padStart(2, '0')} · shelf ${String(location.shelf.number).padStart(2, '0')}`

const HELP_REPLY = 'I can change the wallpaper, schedule a photo onto a shelf and date, walk you to an aisle, filter the mall by date, or add a shop or floor. Try “use the galaxy wallpaper”, “add a photo to Common Ground aisle 2 shelf 1 tomorrow”, or “take me to aisle 3”.'

export const ASSISTANT_SUGGESTIONS = [
  { label: 'Customise the mall', prompt: 'how can I customise the mall?' },
  { label: 'Schedule a photo', prompt: 'add a photo to aisle 2 shelf 1 tomorrow' },
  { label: 'Walk me to a shelf', prompt: 'take me to aisle 3 shelf 2' },
  { label: 'Galaxy wallpaper', prompt: 'use the galaxy wallpaper' },
]

/**
 * Runs the matching agent and returns `{ reply, action }`.
 * `action` is a plan the editor executes; nothing here touches the project.
 */
export function runMallAssistant(message, context = {}) {
  const { project, today, wallpapers = [], selectedShelfId } = context
  const raw = String(message || '').trim()
  const text = raw.toLowerCase()
  if (!text) return { reply: HELP_REPLY, action: null }

  const date = parseDate(text, today)
  const location = resolveLocation(project, text, selectedShelfId)
  const wantsImage = /\b(image|images|photo|photos|picture|pictures|poster|posters|display|displays)\b/.test(text)
  const wantsAdd = /\b(add|put|place|upload|schedule|drop|hang|attach|set)\b/.test(text)
  const wantsWallpaper = /\b(wallpaper|wallpapers|wall|walls|finish|finishes|paint|decor|decorate|theme)\b/.test(text)
  const wallpaper = findWallpaper(text, wallpapers)

  if (wallpaper && (wantsWallpaper || !wantsImage)) {
    return {
      reply: `${wallpaper.name} is now on every shop wall, the corridor bands and the atrium end wall.`,
      action: { type: 'wallpaper', wallpaperId: wallpaper.id, name: wallpaper.name },
    }
  }

  if (wantsImage && (wantsAdd || Boolean(date) || /\b(on|at|to)\b/.test(text))) {
    if (!location) {
      return { reply: 'This mall has no shelf to place an image on yet. Add a shop first, then ask me again.', action: null }
    }
    const startDate = date || today
    const panel = location.slot === null ? null : location.slot + 1
    return {
      reply: `Opening the upload panel for ${locationLabel(location)} — starting ${cleanDate(startDate)}${panel ? `, panel ${panel}` : ''}. Each shelf holds nine panels, so other images can stay up alongside this one.`,
      action: {
        type: 'openSchedule',
        draft: {
          shopId: location.shop.id,
          aisleNumber: location.aisle.number,
          shelfId: location.shelf.id,
          startDate,
          slot: location.slot === null ? undefined : location.slot,
        },
      },
    }
  }

  if (wantsWallpaper || /\b(customis|customiz|design|personaliz|look of the mall)/.test(text)) {
    return {
      reply: 'I opened the design panel. Pick a wallpaper swatch to re-finish every shop, the corridor bands and the atrium wall; use “Add mall space” for more shops or floors, and shelf actions to add aisles and shelving. You can also just tell me a finish, e.g. “use the sunset wallpaper”.',
      action: { type: 'openDesign' },
    }
  }

  if (/\b(remove|delete|clear|wipe)\b/.test(text) && /\b(all|every|everything)\b/.test(text) && /\b(image|images|photo|photos|display|displays|schedule|schedules)\b/.test(text)) {
    return { reply: 'Clearing every shelf image from this mall — confirm the prompt and they are gone.', action: { type: 'clearDisplays' } }
  }

  if (date && /\b(show|showing|what|which|see|filter|preview|jump|view|displays?|on)\b/.test(text)) {
    return {
      reply: `Filtering the mall to ${cleanDate(date)} and walking you to the first shelf with an image.`,
      action: { type: 'jumpDate', date },
    }
  }

  if (/\b(manage|calendar|scheduled|schedule list|all images)\b/.test(text) && !wantsAdd) {
    return { reply: 'Opening the project calendar — every scheduled image, its shelf, panel and dates are listed there.', action: { type: 'openManager' } }
  }

  if (/\b(add|create|new|another)\b/.test(text) && /\b(shop|store|retailer)\b/.test(text)) {
    return { reply: 'Adding a shop on this floor with three aisles of shelving.', action: { type: 'addShop' } }
  }

  if (/\b(add|create|new|another)\b/.test(text) && /\bfloor|storey|story\b/.test(text)) {
    return { reply: 'Adding a floor with a shop on it.', action: { type: 'addFloor' } }
  }

  if (/\b(take me|bring me|walk|navigate|go to|where is|show me|guide|walkway)\b/.test(text) && /\b(aisle|shelf|shop|store|floor)\b/.test(text)) {
    if (!location) return { reply: 'I could not find a matching shelf in this mall.', action: null }
    return {
      reply: `Walking you to ${locationLabel(location)}.`,
      action: { type: 'navigate', shelfId: location.shelf.id },
    }
  }

  return { reply: HELP_REPLY, action: null }
}
