/* The last screen and project are remembered so a refresh returns the visitor
 * to the same place instead of the landing page. */
const SESSION_KEY = 'vms.session.v1'
const PAGES = new Set(['home', 'dashboard', 'editor'])

export function loadSession(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || !PAGES.has(parsed.page)) return null
    return {
      page: parsed.page,
      activeProjectId: typeof parsed.activeProjectId === 'string' && parsed.activeProjectId ? parsed.activeProjectId : null,
    }
  } catch {
    return null
  }
}

export function saveSession(session, storage = globalThis.localStorage) {
  if (!session || !PAGES.has(session.page)) return
  try {
    storage?.setItem(SESSION_KEY, JSON.stringify({
      page: session.page,
      activeProjectId: session.activeProjectId || null,
    }))
  } catch {
    // Storage can be unavailable in private mode; the session simply resets.
  }
}
