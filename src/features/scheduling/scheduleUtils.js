import { normalizeSlot } from './shelfSlots.js'

export function getActiveDisplays(schedules, selectedDate) {
  const activeByShelf = new Map()
  const ordered = [...schedules]
    .filter((schedule) => schedule.startDate <= selectedDate && (!schedule.endDate || schedule.endDate >= selectedDate))
    .sort((a, b) => (
      b.startDate.localeCompare(a.startDate)
      || (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
      || b.id.localeCompare(a.id)
    ))

  for (const schedule of ordered) {
    if (!activeByShelf.has(schedule.shelfId)) activeByShelf.set(schedule.shelfId, schedule)
  }

  return activeByShelf
}

/**
 * Every panel that is showing something on `selectedDate`, grouped by shelf.
 * A shelf can now hold several images, so each shelf maps to a slot-ordered
 * list; when two schedules claim the same panel the newest one wins.
 */
export function getActiveDisplaySlots(schedules, selectedDate) {
  const ordered = [...schedules]
    .filter((schedule) => schedule.startDate <= selectedDate && (!schedule.endDate || schedule.endDate >= selectedDate))
    .sort((a, b) => (
      b.startDate.localeCompare(a.startDate)
      || (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
      || b.id.localeCompare(a.id)
    ))

  const claimed = new Set()
  const activeByShelf = new Map()

  for (const schedule of ordered) {
    const slot = normalizeSlot(schedule.slot)
    const key = `${schedule.shelfId}::${slot}`
    if (claimed.has(key)) continue
    claimed.add(key)
    const list = activeByShelf.get(schedule.shelfId) || []
    list.push({ ...schedule, slot })
    activeByShelf.set(schedule.shelfId, list)
  }

  activeByShelf.forEach((list) => list.sort((a, b) => a.slot - b.slot))
  return activeByShelf
}

export function countActiveDisplays(schedules, selectedDate) {
  let total = 0
  getActiveDisplaySlots(schedules, selectedDate).forEach((list) => { total += list.length })
  return total
}

export function getScheduleLocation(project, shelfId) {
  for (const shop of project.shops || []) {
    for (const aisle of shop.aisles || []) {
      const shelf = aisle.shelves.find((item) => item.id === shelfId)
      if (shelf) return { shop, aisle, shelf }
    }
  }
  return null
}

export function isValidScheduleRange(startDate, endDate) {
  return Boolean(startDate) && (!endDate || endDate >= startDate)
}

export function removeDisplaySchedule(schedules, scheduleId, removeAllImageUses = false) {
  const schedule = schedules.find((item) => item.id === scheduleId)
  if (!schedule) return schedules

  if (removeAllImageUses && schedule.imageId) {
    return schedules.filter((item) => item.imageId !== schedule.imageId)
  }

  return schedules.filter((item) => item.id !== scheduleId)
}
