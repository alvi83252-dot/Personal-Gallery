/* ---------------------------------------------------------------------------
 * Rebuild src/data/finisBuildings.js from Microsoft's Global ML Building
 * Footprints dataset (ODbL, https://github.com/microsoft/GlobalMLBuildingFootprints).
 *
 *   npm run buildings:refresh
 *
 * The dataset is published as per-region, per-quadkey gzipped GeoJSON Lines
 * files. We only download the tiles that touch the village, keep the buildings
 * inside the radius below, convert them to metres around FINIS (x = east,
 * z = south, matching the 3D scene) and write a small module the app imports.
 * ------------------------------------------------------------------------- */

import { createWriteStream } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGunzip } from 'node:zlib'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { FINIS } from '../src/data/finis.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const CACHE = resolve(ROOT, '.tmpbuild')
const OUT = resolve(ROOT, 'src/data/finisBuildings.js')

const RADIUS_METRES = 1300
const LINKS_URL = 'https://minedbuildings.z5.web.core.windows.net/global-buildings/dataset-links.csv'

const METRES_PER_DEGREE = 111320
const metresPerLon = METRES_PER_DEGREE * Math.cos(FINIS.latitude * Math.PI / 180)

function tileQuadKey(latitude, longitude, zoom) {
  const scale = 2 ** zoom
  const x = Math.floor((longitude + 180) / 360 * scale)
  const radians = latitude * Math.PI / 180
  const y = Math.floor((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2 * scale)
  let key = ''
  for (let level = zoom; level > 0; level -= 1) {
    const mask = 1 << (level - 1)
    let digit = 0
    if (x & mask) digit += 1
    if (y & mask) digit += 2
    key += digit
  }
  return key
}

const toLocal = (latitude, longitude) => ({
  x: (longitude - FINIS.longitude) * metresPerLon,
  z: -(latitude - FINIS.latitude) * METRES_PER_DEGREE,
})

function shoelace(ring) {
  let area = 0
  for (let index = 0; index < ring.length; index += 1) {
    const first = ring[index]
    const second = ring[(index + 1) % ring.length]
    area += first.x * second.z - second.x * first.z
  }
  return Math.abs(area) / 2
}

async function download(url, file) {
  await mkdir(dirname(file), { recursive: true })
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} for ${url}`)
  await pipeline(Readable.fromWeb(response.body), createGunzip(), createWriteStream(file))
}

async function main() {
  console.log('Listing the Microsoft building footprint dataset…')
  const links = await (await fetch(LINKS_URL)).text()

  const corner = (dx, dz) => tileQuadKey(
    FINIS.latitude + dz / METRES_PER_DEGREE,
    FINIS.longitude + dx / metresPerLon,
    9,
  )
  const wanted = new Set([
    corner(RADIUS_METRES, RADIUS_METRES),
    corner(RADIUS_METRES, -RADIUS_METRES),
    corner(-RADIUS_METRES, RADIUS_METRES),
    corner(-RADIUS_METRES, -RADIUS_METRES),
    tileQuadKey(FINIS.latitude, FINIS.longitude, 9),
  ])

  const rows = links
    .split('\n')
    .slice(1)
    .map((line) => line.split(','))
    .filter((row) => row[0] === 'Romania' && wanted.has(row[1]))

  if (!rows.length) throw new Error('No Romania tiles matched the Finiș quadkeys.')

  const buildings = []
  const seen = new Set()

  for (const [region, quadkey, url] of rows) {
    const file = resolve(CACHE, `${region}-${quadkey}.csv`)
    console.log(`Downloading ${quadkey}…`)
    await download(url, file)
    const text = await readFile(file, 'utf8')

    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      let feature
      try {
        feature = JSON.parse(line)
      } catch {
        continue
      }
      const ring = feature?.geometry?.coordinates?.[0]
      if (!Array.isArray(ring) || ring.length < 4) continue

      const points = ring.slice(0, -1).map(([longitude, latitude]) => toLocal(latitude, longitude))
      const total = points.reduce((sum, point) => ({ x: sum.x + point.x, z: sum.z + point.z }), { x: 0, z: 0 })
      const centre = { x: total.x / points.length, z: total.z / points.length }
      if (Math.hypot(centre.x, centre.z) > RADIUS_METRES) continue

      const signature = `${centre.x.toFixed(1)}:${centre.z.toFixed(1)}:${points.length}`
      if (seen.has(signature)) continue
      seen.add(signature)

      const area = shoelace(points)
      if (area < 8 || area > 4000) continue
      buildings.push({
        x: Number(centre.x.toFixed(1)),
        z: Number(centre.z.toFixed(1)),
        h: Number(Math.min(6.4, 2.9 + area / 130).toFixed(1)),
        r: Number(Math.min(2.4, 0.9 + area / 300).toFixed(1)),
        p: points.map(({ x, z }) => [Number(x.toFixed(1)), Number(z.toFixed(1))]),
      })
    }
  }

  buildings.sort((a, b) => a.z - b.z || a.x - b.x)
  console.log(`Writing ${buildings.length} buildings to src/data/finisBuildings.js`)

  const body = `/* ---------------------------------------------------------------------------
 * Real buildings around Finiș, Bihor.
 *
 * Generated by \`npm run buildings:refresh\` from Microsoft's Global ML Building
 * Footprints (https://github.com/microsoft/GlobalMLBuildingFootprints, ODbL).
 * Each entry is one footprint in metres from the commune centre, with the
 * centre of the building, a wall height and a roof height. x is east and z is
 * south, which is how the 3D scene is laid out, so the village keeps its real
 * street pattern.
 * ------------------------------------------------------------------------- */

export const FINIS_BUILDINGS_SOURCE = 'Microsoft Global ML Building Footprints · ODbL'

export const FINIS_BUILDINGS = [
${buildings.map((building) => `  { x: ${building.x}, z: ${building.z}, h: ${building.h}, r: ${building.r}, p: ${JSON.stringify(building.p)} },`).join('\n')}
]
`
  await writeFile(OUT, body, 'utf8')
  console.log('Done.')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
