import { useMemo } from 'react'
import { BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial } from 'three'
import { FINIS_BUILDINGS } from '../data/finisBuildings.js'

/* ---------------------------------------------------------------------------
 * The real village, built from real footprints.
 *
 * Every mesh here comes from a surveyed building outline in Microsoft's Global
 * ML Building Footprints (ODbL): walls are extruded from the footprint and a
 * hipped roof is raised over the ridge line. Nothing is invented — the houses
 * sit where they really sit, so the streets around the mall match Finiș.
 * ------------------------------------------------------------------------- */

const WALL_TONES = ['#efe8d8', '#e9dfc8', '#dfe7e4', '#e6d2ab', '#ddd9cd', '#f4ede1', '#d8ccb5', '#e4dcc9']
const ROOF_TONES = ['#96513c', '#7a3f31', '#8a5a45', '#6d5147', '#5c666d', '#a25c43']
const WINDOW_TONE = new Color('#2b3037')

/* Buildings directly under the mall or its forecourt would poke through it. */
const underMall = (building, mallLength) => Math.abs(building.x) < 27 && building.z > -46 && building.z < mallLength + 14

/* The dataset covers the whole commune; the view only needs the streets that
 * read around the mall. Far outliers are also the source of oversized, blank
 * silhouettes on the horizon. */
const VILLAGE_RADIUS = 460
const nearMall = (building) => Math.hypot(building.x, building.z) < 190

function signedArea(ring) {
  let area = 0
  for (let index = 0; index < ring.length; index += 1) {
    const first = ring[index]
    const second = ring[(index + 1) % ring.length]
    area += first[0] * second[1] - second[0] * first[1]
  }
  return area / 2
}

function pushTriangle(positions, colors, color, a, b, c, outward) {
  const ux = b[0] - a[0]
  const uy = b[1] - a[1]
  const uz = b[2] - a[2]
  const vx = c[0] - a[0]
  const vy = c[1] - a[1]
  const vz = c[2] - a[2]
  const nx = uy * vz - uz * vy
  const ny = uz * vx - ux * vz
  const nz = ux * vy - uy * vx
  const flip = outward ? (nx * outward[0] + ny * outward[1] + nz * outward[2] < 0) : false
  const order = flip ? [a, c, b] : [a, b, c]
  for (const point of order) positions.push(point[0], point[1], point[2])
  for (let index = 0; index < 3; index += 1) colors.push(color.r, color.g, color.b)
}

function buildVillage(buildings) {
  const wallPositions = []
  const wallColors = []
  const roofPositions = []
  const roofColors = []
  const windowPositions = []
  const windowColors = []

  buildings.forEach((building, index) => {
    const ring = building.p
    if (!ring || ring.length < 3) return
    const wall = new Color(WALL_TONES[index % WALL_TONES.length])
    const shade = 0.9 + ((index * 37) % 17) / 100
    wall.multiplyScalar(shade)
    const roofColor = new Color(ROOF_TONES[(index * 3 + 1) % ROOF_TONES.length])

    const centre = ring.reduce((sum, point) => [sum[0] + point[0], sum[1] + point[1]], [0, 0])
    centre[0] /= ring.length
    centre[1] /= ring.length

    const clockwise = signedArea(ring) < 0
    const points = clockwise ? [...ring].reverse() : ring
    const height = Math.max(2.4, building.h || 3.2)
    const roofHeight = Math.max(0.7, building.r || 1.4)

    /* Walls: one flat-shaded quad per footprint edge. */
    for (let step = 0; step < points.length; step += 1) {
      const from = points[step]
      const to = points[(step + 1) % points.length]
      const midX = (from[0] + to[0]) / 2 - centre[0]
      const midZ = (from[1] + to[1]) / 2 - centre[1]
      const outward = [midX, 0, midZ]
      const a = [from[0], 0, from[1]]
      const b = [to[0], 0, to[1]]
      const c = [to[0], height, to[1]]
      const d = [from[0], height, from[1]]
      pushTriangle(wallPositions, wallColors, wall, a, b, c, outward)
      pushTriangle(wallPositions, wallColors, wall, a, c, d, outward)
    }

    /* Windows break up every facade that stands near the mall; distant
     * buildings only get them on their longest wall to stay cheap. */
    const detailed = nearMall(building)
    let longest = 0
    let longestStart = 0
    for (let step = 0; step < points.length; step += 1) {
      const from = points[step]
      const to = points[(step + 1) % points.length]
      const length = Math.hypot(to[0] - from[0], to[1] - from[1])
      if (length > longest) {
        longest = length
        longestStart = step
      }
    }
    for (let wallIndex = 0; wallIndex < points.length; wallIndex += 1) {
      if (!detailed && wallIndex !== longestStart) continue
      const from = points[wallIndex]
      const to = points[(wallIndex + 1) % points.length]
      const length = Math.hypot(to[0] - from[0], to[1] - from[1])
      if (length < 4) continue
      const alongX = (to[0] - from[0]) / length
      const alongZ = (to[1] - from[1]) / length
      const normalX = alongZ
      const normalZ = -alongX
      const windows = Math.max(1, Math.min(detailed ? 12 : 4, Math.floor(length / 3.4)))
      for (let windowIndex = 0; windowIndex < windows; windowIndex += 1) {
        const t = (windowIndex + 0.5) / windows
        const x = from[0] + (to[0] - from[0]) * t + normalX * 0.05
        const z = from[1] + (to[1] - from[1]) * t + normalZ * 0.05
        const halfWidth = Math.min(0.44, length / windows * 0.22)
        const y = Math.min(height - 0.7, height * 0.58)
        const a = [x - alongX * halfWidth, y - 0.48, z - alongZ * halfWidth]
        const b = [x + alongX * halfWidth, y - 0.48, z + alongZ * halfWidth]
        const c = [x + alongX * halfWidth, y + 0.48, z + alongZ * halfWidth]
        const d = [x - alongX * halfWidth, y + 0.48, z - alongZ * halfWidth]
        pushTriangle(windowPositions, windowColors, WINDOW_TONE, a, b, c, [normalX, 0, normalZ])
        pushTriangle(windowPositions, windowColors, WINDOW_TONE, a, c, d, [normalX, 0, normalZ])
      }
    }

    /* Hipped roof: every wall top meets a ridge line along the long axis. */
    let farA = points[0]
    let farB = points[0]
    let span = 0
    for (let first = 0; first < points.length; first += 1) {
      for (let second = first + 1; second < points.length; second += 1) {
        const distance = Math.hypot(points[first][0] - points[second][0], points[first][1] - points[second][1])
        if (distance > span) {
          span = distance
          farA = points[first]
          farB = points[second]
        }
      }
    }
    const axisX = span > 0 ? (farB[0] - farA[0]) / span : 1
    const axisZ = span > 0 ? (farB[1] - farA[1]) / span : 0
    const ridgeHalf = Math.max(0.3, span / 2 - Math.min(2.2, span * 0.22))
    const eaves = points.map((point) => {
      const offsetX = point[0] - centre[0]
      const offsetZ = point[1] - centre[1]
      const length = Math.hypot(offsetX, offsetZ) || 1
      return [point[0] + offsetX / length * 0.28, point[1] + offsetZ / length * 0.28]
    })
    const ridgeY = height + roofHeight
    const ridgePoint = (point) => {
      const along = (point[0] - centre[0]) * axisX + (point[1] - centre[1]) * axisZ
      const clamped = Math.max(-ridgeHalf, Math.min(ridgeHalf, along))
      return [centre[0] + axisX * clamped, ridgeY, centre[1] + axisZ * clamped]
    }

    for (let step = 0; step < eaves.length; step += 1) {
      const from = eaves[step]
      const to = eaves[(step + 1) % eaves.length]
      const fromRidge = ridgePoint(from)
      const toRidge = ridgePoint(to)
      /* wall top and ridge, wound so the face looks upward and outward */
      pushTriangle(
        roofPositions, roofColors, roofColor,
        [from[0], height, from[1]], [to[0], height, to[1]], toRidge,
        [0, 1, 0],
      )
      pushTriangle(
        roofPositions, roofColors, roofColor,
        [from[0], height, from[1]], toRidge, fromRidge,
        [0, 1, 0],
      )
    }
  })

  const geometry = (positions, colors) => {
    const buffer = new BufferGeometry()
    buffer.setAttribute('position', new Float32BufferAttribute(positions, 3))
    if (colors.length) buffer.setAttribute('color', new Float32BufferAttribute(colors, 3))
    buffer.computeVertexNormals()
    return buffer
  }

  return {
    walls: geometry(wallPositions, wallColors),
    roofs: geometry(roofPositions, roofColors),
    windows: geometry(windowPositions, windowColors),
  }
}

const wallMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 })
const roofMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 })
const windowMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.25 })

export default function FinisBuildings({ mallLength = 40, quality = 'high' }) {
  const geometries = useMemo(() => {
    const usable = FINIS_BUILDINGS.filter((building) => !underMall(building, mallLength) && Math.hypot(building.x, building.z) < VILLAGE_RADIUS)
    const capped = quality === 'low'
      ? [...usable].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, 360)
      : usable
    return buildVillage(capped)
  }, [mallLength, quality])

  return <group>
    <mesh geometry={geometries.walls} material={wallMaterial} receiveShadow />
    <mesh geometry={geometries.roofs} material={roofMaterial} receiveShadow />
    <mesh geometry={geometries.windows} material={windowMaterial} />
  </group>
}
