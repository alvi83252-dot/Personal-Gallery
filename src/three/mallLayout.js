export const FLOOR_HEIGHT = 5.2
export const MALL_ROW_DEPTH = 22

/* Escalator bank: two 1.24 m flights inside the atrium, tucked against the
 * right-hand balcony edge so the central walking line stays clear. */
export const ESCALATOR = {
  run: 8,
  halfWidth: 0.62,
  lanes: [1.35, 2.8],
  landingDepth: 2.6,
}

export function getEscalatorBottomZ(mallLength, floorIndex = 0) {
  /* One bank per floor, spaced a shop row apart, so every level has its own
   * visible set of escalators instead of one bank at the far end. */
  return Math.min(mallLength - 16, 6 + floorIndex * 22)
}

export function getEscalatorTopZ(mallLength, floorIndex = 0) {
  return getEscalatorBottomZ(mallLength, floorIndex) - ESCALATOR.run
}

/* The opening the bank needs in the balcony balustrade. */
export function getEscalatorGap(mallLength, floorIndex = 0) {
  const top = getEscalatorTopZ(mallLength, floorIndex)
  return [top - 2.4, top + 0.6]
}

export function getShopFloorIndex(project, shop) {
  const floorIndex = (project.floors || []).findIndex((floor) => floor.id === shop.floorId)
  return Math.max(0, floorIndex)
}

export function getShopWorldPosition(project, shop) {
  const floorIndex = getShopFloorIndex(project, shop)
  const shopsOnFloor = (project.shops || []).filter((item) => getShopFloorIndex(project, item) === floorIndex)
  const shopIndex = Math.max(0, shopsOnFloor.findIndex((item) => item.id === shop.id))
  const row = Math.floor(shopIndex / 2)
  return [shopIndex % 2 === 0 ? -10.5 : 10.5, floorIndex * FLOOR_HEIGHT, row * MALL_ROW_DEPTH]
}

export function getAisleLocalZ(aisleIndex, aisleCount) {
  return -((aisleCount - 1) * 3) / 2 + aisleIndex * 3
}

export function getShelfLocalX(shelfIndex, shelfCount) {
  const spacing = Math.min(1.75, 5 / Math.max(1, shelfCount - 1))
  return -((shelfCount - 1) * spacing) / 2 + shelfIndex * spacing
}

export function getShelfWorldPosition(project, shop, aisle, shelf) {
  const shopPosition = getShopWorldPosition(project, shop)
  const aisleIndex = shop.aisles.findIndex((item) => item.id === aisle.id)
  const shelfIndex = aisle.shelves.findIndex((item) => item.id === shelf.id)
  return [
    shopPosition[0] + getShelfLocalX(shelfIndex, aisle.shelves.length),
    shopPosition[1],
    shopPosition[2] + getAisleLocalZ(aisleIndex, shop.aisles.length),
  ]
}
