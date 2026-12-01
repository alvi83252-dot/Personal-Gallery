/* ---------------------------------------------------------------------------
 * The view the mall looks out on.
 *
 * Not a generic town and not a mall: a short list of real hills, each with its
 * own coordinates, terrain and landmark so the same building sits in a
 * recognisable place. The first entry is the default when a project has not
 * chosen one. Coordinates also drive sunrise/sunset and the fallback weather
 * when the visitor has not shared a location.
 * ------------------------------------------------------------------------- */

export const DEFAULT_VIEWPOINT_ID = 'coombe-hill'

export const VIEWPOINTS = [
  {
    id: 'coombe-hill',
    name: 'Coombe Hill',
    county: 'Buckinghamshire',
    country: 'England',
    area: 'Chiltern Hills',
    latitude: 51.7453,
    longitude: -0.7714,
    elevation: 260,
    summary: 'The chalk escarpment above Wendover, with the Edward VII monument on the ridge and Ivinghoe Beacon on the far skyline.',
    credit: 'Coombe Hill & Ivinghoe Beacon · Chiltern escarpment · chalk grassland and beech hangers',
    chalk: true,
    wooded: false,
    treeDensity: 1,
    landmarks: [
      { kind: 'monument', x: -152, z: -222, radius: 74, height: 15 },
      { kind: 'beacon', x: 192, z: -264, radius: 68, height: 32 },
    ],
  },
  {
    id: 'ivinghoe-beacon',
    name: 'Ivinghoe Beacon',
    county: 'Buckinghamshire',
    country: 'England',
    area: 'Chiltern Hills',
    latitude: 51.8419,
    longitude: -0.6006,
    elevation: 233,
    summary: 'The bare chalk beacon at the eastern end of the Chilterns, with the Ridgeway running out over the vale.',
    credit: 'Ivinghoe Beacon · Chiltern escarpment · open chalk downland and the Ridgeway',
    chalk: true,
    wooded: false,
    treeDensity: 0.5,
    landmarks: [
      { kind: 'beacon', x: -118, z: -206, radius: 86, height: 36 },
      { kind: 'monument', x: 214, z: -282, radius: 62, height: 16 },
    ],
  },
  {
    id: 'coopers-hill',
    name: "Cooper's Hill",
    county: 'Surrey',
    country: 'England',
    area: 'Runnymede',
    latitude: 51.4435,
    longitude: -0.5524,
    elevation: 92,
    summary: 'The wooded hill above Runnymede next to Royal Holloway, with the Magna Carta memorial in the trees and the Thames valley below.',
    credit: "Cooper's Hill, Runnymede · Thames valley woods · Magna Carta memorial",
    chalk: false,
    wooded: true,
    treeDensity: 1.5,
    landmarks: [
      { kind: 'memorial', x: -138, z: -214, radius: 78, height: 24 },
    ],
  },
  {
    id: 'dunstable-downs',
    name: 'Dunstable Downs',
    county: 'Bedfordshire',
    country: 'England',
    area: 'Chiltern Hills',
    latitude: 51.8645,
    longitude: -0.5341,
    elevation: 243,
    summary: 'The wide chalk ridge above Dunstable, all sky and kite flyers, with the Icknield Way running along the top.',
    credit: 'Dunstable Downs · Chiltern escarpment · open chalk downland and kite skies',
    chalk: true,
    wooded: false,
    treeDensity: 0.6,
    landmarks: [
      { kind: 'trig', x: 148, z: -232, radius: 72, height: 26 },
      { kind: 'beacon', x: -192, z: -272, radius: 62, height: 30 },
    ],
  },
]

export const VIEWPOINT = VIEWPOINTS[0]

export function getViewpoint(id) {
  return VIEWPOINTS.find((viewpoint) => viewpoint.id === id) || VIEWPOINT
}

export function viewpointLabel(viewpoint = VIEWPOINT) {
  return `${viewpoint.name}, ${viewpoint.county} · ${viewpoint.country}`
}

export const VIEWPOINT_LABEL = viewpointLabel(VIEWPOINT)
