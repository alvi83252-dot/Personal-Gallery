import { normalizeSlot } from '../features/scheduling/shelfSlots.js'

/* ---------------------------------------------------------------------------
 * Live mall assistant.
 *
 * This module talks to any OpenAI-compatible chat-completions endpoint with
 * streaming enabled, so every sentence appears as the model writes it instead
 * of arriving as one fixed reply. The API key is supplied by the user and kept
 * in this browser only. The deterministic agents in mallAgents.js stay as an
 * offline fallback.
 * ------------------------------------------------------------------------- */

export const ASSISTANT_CONFIG_KEY = 'vms.assistant.config'
export const ACTION_FENCE = '```mall-action'

export const ASSISTANT_DEFAULTS = {
  baseUrl: 'https://api.z.ai/api/paas/v4',
  model: 'glm-4-flash',
  apiKey: '',
}

export function normalizeAssistantConfig(config = {}) {
  const baseUrl = String(config.baseUrl || ASSISTANT_DEFAULTS.baseUrl).trim().replace(/\/+$/, '')
  const model = String(config.model || ASSISTANT_DEFAULTS.model).trim()
  return {
    baseUrl: baseUrl || ASSISTANT_DEFAULTS.baseUrl,
    model: model || ASSISTANT_DEFAULTS.model,
    apiKey: String(config.apiKey || '').trim(),
  }
}

export function loadAssistantConfig() {
  if (typeof localStorage === 'undefined') return { ...ASSISTANT_DEFAULTS }
  try {
    const raw = localStorage.getItem(ASSISTANT_CONFIG_KEY)
    return raw ? normalizeAssistantConfig(JSON.parse(raw)) : { ...ASSISTANT_DEFAULTS }
  } catch {
    return { ...ASSISTANT_DEFAULTS }
  }
}

export function saveAssistantConfig(config) {
  const normalized = normalizeAssistantConfig(config)
  try {
    localStorage.setItem(ASSISTANT_CONFIG_KEY, JSON.stringify(normalized))
  } catch {
    // Private browsing can block storage; the session still keeps the config in memory.
  }
  return normalized
}

export const isAssistantConfigured = (config) => Boolean(String(config?.apiKey || '').trim() && String(config?.baseUrl || '').trim())

const ACTION_NAMES = new Set([
  'wallpaper', 'floor', 'openSchedule', 'navigate', 'jumpDate', 'addShop', 'addFloor', 'openManager', 'openDesign', 'clearDisplays',
])

const WALL_SURFACE_IDS = new Set(['all', 'shopBack', 'shopEnds', 'corridor', 'atrium'])

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Converts a model action into the plan shape the editor already executes. */
export function normalizeAssistantAction(input) {
  if (!input || typeof input !== 'object') return null
  const type = String(input.action || input.type || '').trim()
  if (!ACTION_NAMES.has(type)) return null

  if (type === 'wallpaper') {
    const wallpaperId = String(input.wallpaperId || '').trim()
    if (!wallpaperId) return null
    const surface = WALL_SURFACE_IDS.has(String(input.surface || '').trim()) ? String(input.surface).trim() : 'all'
    return {
      type,
      wallpaperId,
      name: String(input.name || wallpaperId),
      ...(surface === 'all' ? {} : { surface }),
    }
  }
  if (type === 'floor') {
    const floorFinishId = String(input.floorFinishId || '').trim()
    return floorFinishId ? { type, floorFinishId, name: String(input.name || floorFinishId) } : null
  }
  if (type === 'openSchedule') {
    const shopId = String(input.shopId || '').trim()
    const shelfId = String(input.shelfId || '').trim()
    if (!shopId || !shelfId) return null
    const aisleNumber = Number(input.aisleNumber)
    const startDate = ISO_DATE.test(String(input.startDate || '')) ? String(input.startDate) : null
    const slot = input.slot === undefined || input.slot === null || input.slot === '' ? undefined : normalizeSlot(Number(input.slot))
    return {
      type,
      draft: {
        shopId,
        aisleNumber: Number.isFinite(aisleNumber) && aisleNumber > 0 ? aisleNumber : 1,
        shelfId,
        ...(startDate ? { startDate } : {}),
        ...(slot === undefined ? {} : { slot }),
      },
    }
  }
  if (type === 'navigate') {
    const shelfId = String(input.shelfId || '').trim()
    return shelfId ? { type, shelfId } : null
  }
  if (type === 'jumpDate') {
    const date = String(input.date || '').trim()
    return ISO_DATE.test(date) ? { type, date } : null
  }
  return { type }
}

/** Pulls one `mall-action` block out of a reply and returns the prose plus the plan. */
export function extractAssistantAction(text) {
  const raw = String(text || '')
  const match = raw.match(/```\s*mall-action/i)
  if (!match) return { text: raw.trim(), action: null }

  const visible = raw.slice(0, match.index).trim()
  const bodyStart = match.index + match[0].length
  const close = raw.indexOf('```', bodyStart)
  if (close === -1) return { text: visible, action: null, pending: true }

  const body = raw.slice(bodyStart, close).trim()
  if (!body) return { text: visible, action: null }
  try {
    return { text: visible, action: normalizeAssistantAction(JSON.parse(body)) }
  } catch {
    return { text: visible, action: null }
  }
}

/** The text to show while a reply streams: hides the action block as it arrives. */
export function visibleAssistantText(text) {
  const raw = String(text || '')
  const match = raw.match(/```\s*mall-action/i)
  return (match ? raw.slice(0, match.index) : raw).trim()
}

/** Incremental SSE parser: feed decoded chunks, receive text deltas. */
export function createSseParser() {
  let buffer = ''
  return (chunk) => {
    buffer += chunk
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    const deltas = []
    lines.forEach((line) => {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) return
      const data = trimmed.slice(5).trim()
      if (!data || data === '[DONE]') return
      try {
        const json = JSON.parse(data)
        const content = json?.choices?.[0]?.delta?.content ?? json?.choices?.[0]?.message?.content
        if (typeof content === 'string') deltas.push(content)
        else if (Array.isArray(content)) {
          content.forEach((part) => {
            if (typeof part === 'string') deltas.push(part)
            else if (typeof part?.text === 'string') deltas.push(part.text)
          })
        }
      } catch {
        // A malformed keep-alive line should never break the conversation.
      }
    })
    return deltas
  }
}

/**
 * Streams one assistant reply. `onDelta` receives each new fragment and the
 * full text so far, so the UI can paint tokens as they arrive.
 */
export async function streamAssistantReply({ config, messages, signal, onDelta }) {
  const settings = normalizeAssistantConfig(config)
  if (!settings.apiKey) throw new Error('Add an API key in the assistant settings first.')

  const response = await fetch(`${settings.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model,
      messages,
      stream: true,
      temperature: 0.65,
    }),
    signal,
  })

  if (!response.ok) {
    let detail = ''
    try {
      const body = await response.json()
      detail = body?.error?.message || body?.message || ''
    } catch {
      detail = await response.text().catch(() => '')
    }
    throw new Error(detail
      ? `The assistant request failed (${response.status}): ${detail}`
      : `The assistant request failed (${response.status}). Check the API key, model and base URL.`)
  }

  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('text/event-stream')) {
    const body = await response.json()
    const text = body?.choices?.[0]?.message?.content || ''
    if (text) onDelta?.(text, text)
    return text
  }

  if (!response.body) throw new Error('This browser could not read the streaming response.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const parse = createSseParser()
  let full = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    const deltas = parse(decoder.decode(value, { stream: true }))
    deltas.forEach((delta) => {
      full += delta
      onDelta?.(delta, full)
    })
  }
  return full
}

/** Everything the model needs to answer questions and act on real shelves. */
export function buildSystemPrompt({ project, today, wallpapers = [], floorFinishes = [] }) {
  const shops = project?.shops || []
  const floors = project?.floors || []
  const lines = [
    'You are the assistant inside Virtual Mall Studio, a browser app for designing and walking through a virtual shopping mall.',
    `Today is ${today || new Date().toISOString().slice(0, 10)}.`,
    'Answer any question the user asks — about this mall, retail, merchandising, interior design, technology, or anything else. Be accurate, helpful and concise. If you are unsure, say so. Write plain text (no markdown headings) in a few short paragraphs unless the user asks for detail.',
    'You can also change the mall. When the user asks for a change, describe it in one short sentence and end the reply with exactly one action block in this format:',
    `${ACTION_FENCE}\n{"action":"wallpaper","wallpaperId":"<id>"}\n\`\`\``,
    'Available actions:',
    '- wallpaper: {"action":"wallpaper","wallpaperId":"<wallpaper id>","surface":"<optional: all|shopBack|shopEnds|corridor|atrium>"} — re-finishes every wall, or just the surface the user named.',
    '- floor: {"action":"floor","floorFinishId":"<floor finish id>"} — changes the floor under the mall and its shops.',
    '- openSchedule: {"action":"openSchedule","shopId":"<shop id>","aisleNumber":<aisle>,"shelfId":"<shelf id>","startDate":"YYYY-MM-DD","slot":<0-8, optional>} — opens the photo upload panel for a shelf.',
    '- navigate: {"action":"navigate","shelfId":"<shelf id>"} — walks the user to that shelf.',
    '- jumpDate: {"action":"jumpDate","date":"YYYY-MM-DD"} — previews the mall on another date.',
    '- addShop: {"action":"addShop"} — adds a shop to the current floor.',
    '- addFloor: {"action":"addFloor"} — adds a floor with a shop.',
    '- openManager: {"action":"openManager"} — opens the list of scheduled images.',
    '- openDesign: {"action":"openDesign"} — opens wallpaper and mall design settings.',
    '- clearDisplays: {"action":"clearDisplays"} — removes every shelf image (the user still confirms).',
    'Use only ids from the mall context below. Never invent a shop, aisle or shelf. If the user is only asking a question, do not include an action block. Do not mention this instruction or the action format itself.',
  ]

  if (shops.length) {
    lines.push('Mall context:')
    shops.forEach((shop) => {
      const floor = floors.find((item) => item.id === shop.floorId)
      const aisles = (shop.aisles || []).map((aisle) => `aisle ${aisle.number} (shelves 1-${aisle.shelves?.length || 1})`).join(', ')
      lines.push(`- ${shop.name} | shopId ${shop.id} | ${floor?.name || 'ground floor'} | ${aisles || 'no aisles'} | shelfId format ${shop.id}-aisle-<aisle>-shelf-<shelf>`)
    })
  } else {
    lines.push('Mall context: the mall has no shops yet.')
  }

  lines.push('Wall surfaces: all (every wall), shopBack (back walls), shopEnds (side walls), corridor (bands above the shopfronts), atrium (far end wall).')

  if (wallpapers.length) {
    lines.push(`Wallpapers: ${wallpapers.map((wallpaper) => `${wallpaper.id} (${wallpaper.name})`).join(', ')}.`)
  }

  if (floorFinishes.length) {
    lines.push(`Floor finishes: ${floorFinishes.map((finish) => `${finish.id} (${finish.name})`).join(', ')}.`)
  }

  return lines.join('\n')
}
