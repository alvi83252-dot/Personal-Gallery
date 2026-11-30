import { createDefaultProject } from '../data/defaults.js'

const STORAGE_KEY = 'virtual-mall-studio.projects.v1'

export function loadProjects() {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (!saved) return []
  const parsed = JSON.parse(saved)
  if (!Array.isArray(parsed)) throw new Error('Saved projects data has an invalid format.')
  return parsed
}

export function saveProjects(projects) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects))
}

export function makeProject(name) {
  return createDefaultProject(name)
}
