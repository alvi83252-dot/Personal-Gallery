export function createDefaultProject(name = 'Untitled mall') {
  const shops = [
    'Atelier Market',
    'Common Ground',
    'Northstar Grocers',
    'Form & Field',
    'Bloom Market',
    'Solara House',
    'Arc & Row',
    'Little Orchard',
  ]
  const floors = [
    { id: 'floor-1', name: 'Ground floor' },
    { id: 'floor-2', name: 'Upper floor' },
  ]
  return {
    id: crypto.randomUUID(),
    name,
    design: { wallpaperId: 'plaster', skyMode: 'auto' },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    floors,
    members: [
      { id: 'local-owner', name: 'You', role: 'Administrator', initials: 'YO' },
    ],
    displaySchedules: [],
    shops: shops.map((shopName, shopIndex) => ({
      id: `shop-${shopIndex + 1}`,
      name: shopName,
      floorId: shopIndex < 4 ? 'floor-1' : 'floor-2',
      aisles: [1, 2, 3, 4].map((aisleNumber) => ({
        id: `shop-${shopIndex + 1}-aisle-${aisleNumber}`,
        number: aisleNumber,
        shelves: [1, 2, 3].map((shelfNumber) => ({
          id: `shop-${shopIndex + 1}-aisle-${aisleNumber}-shelf-${shelfNumber}`,
          number: shelfNumber,
          width: 1.8,
          height: 1.65,
          depth: 0.48,
          products: [],
        })),
      })),
    })),
  }
}
