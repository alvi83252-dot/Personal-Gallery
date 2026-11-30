import { createDefaultProject } from '../data/defaults.js'

const STORAGE_KEY = 'virtual-mall-studio.projects.v1'

const isProject = (value) => Boolean(value)
  && typeof value === 'object'
  && typeof value.id === 'string'
  && value.id.length > 0
  && typeof value.name === 'string'
  && Array.isArray(value.shops)

/* A corrupt or half-written entry must never stop the studio from opening, so
 * unreadable storage falls back to an empty workspace. */
export function loadProjects(storage = globalThis.localStorage) {
  try {
    const saved = storage?.getItem(STORAGE_KEY)
    if (!saved) return []
    const parsed = JSON.parse(saved)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isProject)
  } catch {
    return []
  }
}

export function saveProjects(projects, storage = globalThis.localStorage) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(projects))
    return true
  } catch (error) {
    console.warn('Projects could not be saved in this browser.', error)
    return false
  }
}

export function makeProject(name) {
  return createDefaultProject(name)
}
