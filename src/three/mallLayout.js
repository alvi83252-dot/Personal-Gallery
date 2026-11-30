export const FLOOR_HEIGHT = 5.2
export const MALL_ROW_DEPTH = 22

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
