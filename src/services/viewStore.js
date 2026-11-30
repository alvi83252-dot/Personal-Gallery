/*
 * Remembers where the visitor left the mall: camera mode, floor, the exact
 * first-person spot and the last architectural orbit. One small record per
 * project, kept in this browser so a refresh lands in the same place.
 */
export const VIEW_STORAGE_KEY = 'vms.view.v1'
const MAX_PROJECTS = 12
const MODES = new Set(['walk', 'editor', 'outside'])

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value)
const clampAngle = (value) => (isFiniteNumber(value) ? Math.max(-Math.PI * 2, Math.min(Math.PI * 2, value)) : 0)

export function normalizeVector3(value) {
  return Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber)
    ? value.map((item) => Number(item))
    : null
}

export function normalizeView(input) {
  if (!input || typeof input !== 'object') return null
  const view = {
    mode: MODES.has(input.mode) ? input.mode : 'walk',
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : new Date().toISOString(),
  }
  if (typeof input.floorId === 'string' && input.floorId) view.floorId = input.floorId
  if (typeof input.selectedShelfId === 'string' && input.selectedShelfId) view.selectedShelfId = input.selectedShelfId

  const walkPosition = normalizeVector3(input.walk?.position)
  if (walkPosition) {
    view.walk = {
      position: walkPosition,
      yaw: clampAngle(input.walk.yaw),
      pitch: clampAngle(input.walk.pitch),
    }
  }

  const orbitPosition = normalizeVector3(input.orbit?.position)
  const orbitTarget = normalizeVector3(input.orbit?.target)
  if (orbitPosition && orbitTarget) view.orbit = { position: orbitPosition, target: orbitTarget }

  if (!view.walk && !view.orbit) return null
  return view
}

function readMap(storage) {
  try {
    const raw = storage?.getItem(VIEW_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

export function loadView(projectId, storage = globalThis.localStorage) {
  if (!projectId) return null
  return normalizeView(readMap(storage)[projectId])
}

export function saveView(projectId, input, storage = globalThis.localStorage) {
  const view = normalizeView({ ...input, updatedAt: new Date().toISOString() })
  if (!projectId || !view) return null
  try {
    const map = { ...readMap(storage), [projectId]: view }
    const entries = Object.entries(map)
      .sort((a, b) => String(b[1]?.updatedAt || '').localeCompare(String(a[1]?.updatedAt || '')))
      .slice(0, MAX_PROJECTS)
    storage?.setItem(VIEW_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    // Private browsing can block storage; the session still keeps its spot.
  }
  return view
}

export function clearView(projectId, storage = globalThis.localStorage) {
  try {
    const map = readMap(storage)
    delete map[projectId]
    storage?.setItem(VIEW_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

