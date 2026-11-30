/* A supermarket bay is 1.3m wide with three usable decks, so it can hold nine
 * small display panels: three columns by three rows. Images are placed in one
 * panel at a time, which is what lets several images share a single shelf. */
export const SHELF_SLOT_COLUMNS = 3
export const SHELF_SLOT_ROWS = 3
export const SHELF_SLOT_COUNT = SHELF_SLOT_COLUMNS * SHELF_SLOT_ROWS

export function normalizeSlot(value) {
  const slot = Number(value)
  if (!Number.isFinite(slot)) return 0
  return Math.min(SHELF_SLOT_COUNT - 1, Math.max(0, Math.trunc(slot)))
}

export function getSlotGrid(slot) {
  const index = normalizeSlot(slot)
  return { row: Math.floor(index / SHELF_SLOT_COLUMNS), column: index % SHELF_SLOT_COLUMNS }
}

export function describeSlot(slot) {
  const { row, column } = getSlotGrid(slot)
  return `row ${row + 1}, panel ${column + 1}`
}

/** Slots occupied on a shelf by displays that overlap `date`. */
export function getTakenSlots(schedules, shelfId, date, exceptId) {
  const taken = new Set()
  ;(schedules || []).forEach((schedule) => {
    if (schedule.id === exceptId || schedule.shelfId !== shelfId) return
    if (schedule.startDate > date || (schedule.endDate && schedule.endDate < date)) return
    taken.add(normalizeSlot(schedule.slot))
  })
  return taken
}

/** The first panel still free on a shelf for a date, or 0 when all are used. */
export function firstFreeSlot(schedules, shelfId, date, exceptId) {
  const taken = getTakenSlots(schedules, shelfId, date, exceptId)
  for (let slot = 0; slot < SHELF_SLOT_COUNT; slot += 1) {
    if (!taken.has(slot)) return slot
  }
  return 0
}
