import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useLoader } from '@react-three/fiber'
import {
  BoxGeometry,
  CanvasTexture,
  ClampToEdgeWrapping,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FLOOR_HEIGHT, getAisleLocalZ, getShopWorldPosition, getShelfLocalX } from './mallLayout.js'
import { getSlotGrid, normalizeSlot } from '../features/scheduling/shelfSlots.js'
import { getFloorFinishMaterial, getWallFinishId, getWallpaperMaterial } from '../data/wallpapers.js'
import { getScaledTexture } from './materialsLibrary.js'
import SlidingDoors from './SlidingDoors.jsx'
import { NeonFrame, getNeonMaterial, neonColorFor } from './neon.jsx'

// Shop floors are 0.18m marble slabs, so shelving stands on top of one.
export const SHELF_BASE_Y = 0.18
export const HIT_HEIGHT = 2.06
export const SHOP_ENTRY_HALF_WIDTH = 1.2
export const SHOP_FACADE_X = 3.6
export const CORRIDOR_EDGE = 3.5
export const SPAWN_Z = 12.5
export const shopAccents = ['#e66d58', '#4bafa0', '#edb64d', '#a783c4', '#e786a8', '#4d8ec4', '#d97b43', '#6eaa68']

/* The glass lift stands against the right-hand side of the entrance atrium. The
 * balconies are cut around it so the same shaft serves every floor. */
export const ELEVATOR = { x: 5.35, z: -8.55, half: 1.25, cabHalf: 1.02 }
/* A real lift is deliberately unhurried: the cab and the rider's camera use the
 * same travel time so the doors only part after the car has settled. */
export const LIFT_TRAVEL_SECONDS = 5.4

const marbleTexturePaths = [
  '/textures/marble_01_diff_1k.jpg',
  '/textures/marble_01_nor_gl_1k.jpg',
  '/textures/marble_01_rough_1k.jpg',
]

let shelfAssetErrorLogged = false

export function preloadMallAssets() {
  useLoader.preload(TextureLoader, marbleTexturePaths)
}

export const shopDepth = (shop) => Math.max(11, ((shop?.aisles?.length || 1) - 1) * 3 + 6)

const standard = (color, options = {}) => new MeshStandardMaterial({ color, ...options })
const glowing = (color, emissiveIntensity, color2 = '#fff6e6') => new MeshStandardMaterial({
  color: color2,
  emissive: new Color(color),
  emissiveIntensity,
  roughness: 0.68,
  metalness: 0,
})

/* ---------------------------------------------------------------------------
 * Shared materials. One instance per surface type keeps the shader/material
 * count low; the marble cache below stops us cloning 1k textures per shop.
 * ------------------------------------------------------------------------- */
export const MAT = {
  plaster: standard('#efe8dd', { roughness: 0.94 }),
  plasterWarm: standard('#e8dccb', { roughness: 0.92 }),
  stone: standard('#ded5c6', { roughness: 0.74 }),
  concrete: standard('#c9c2b4', { roughness: 0.88 }),
  dark: standard('#28323a', { roughness: 0.44, metalness: 0.14 }),
  metal: standard('#8f8676', { metalness: 0.62, roughness: 0.34 }),
  bronze: standard('#b08a55', { metalness: 0.74, roughness: 0.28 }),
  wood: standard('#a9855c', { roughness: 0.6 }),
  soil: standard('#4d3f31', { roughness: 0.96 }),
  foliage: standard('#4f7355', { roughness: 0.92 }),
  foliageLight: standard('#6d9163', { roughness: 0.92 }),
  trunk: standard('#6f5a45', { roughness: 0.9 }),
  water: new MeshPhysicalMaterial({ color: '#83b0b4', roughness: 0.06, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.4 }),
  glass: new MeshPhysicalMaterial({ color: '#cfe3e5', transparent: true, opacity: 0.13, roughness: 0.02, metalness: 0, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.35, side: DoubleSide, depthWrite: false }),
  balustrade: new MeshPhysicalMaterial({ color: '#bcd6da', transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.25, side: DoubleSide }),
  light: glowing('#ffe2ab', 1.35),
  lightCool: glowing('#dcefff', 1.05),
  skylight: new MeshStandardMaterial({ color: '#eef8ff', emissive: new Color('#dcecff'), emissiveIntensity: 0.85, roughness: 0.9, side: DoubleSide }),
  inlay: standard('#b5a281', { roughness: 0.26, metalness: 0.85, envMapIntensity: 1.2 }),
  frame: standard('#3f464b', { roughness: 0.3, metalness: 0.65, envMapIntensity: 1.15 }),
  mat: standard('#d9d3c4', { roughness: 0.9 }),
  storeGlass: new MeshPhysicalMaterial({ color: '#dcecee', transparent: true, opacity: 0.18, roughness: 0.03, metalness: 0, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.35, side: DoubleSide, depthWrite: false }),
}

const accentCache = new Map()
export const accentMaterial = (color) => {
  let material = accentCache.get(color)
  if (!material) {
    material = standard(color, { roughness: 0.52 })
    accentCache.set(color, material)
  }
  return material
}

const marbleCache = new Map()

export function MarbleFloorMaterial({ repeatX, repeatY, anisotropy = 4, quality = 'high' }) {
  const sources = useLoader(TextureLoader, marbleTexturePaths)
  const key = `${repeatX}:${repeatY}:${anisotropy}:${quality}`
  const material = useMemo(() => {
    const cached = marbleCache.get(key)
    if (cached) return cached
    /* The photographed set is decoded once and scaled to the tier's budget:
     * 1024 px on high, 512 on medium, 256 on low, shared by every shop. */
    const [diffuse, normal, roughness] = sources.map((source, index) => {
      const scaled = getScaledTexture(marbleTexturePaths[index], source, quality, { srgb: index === 0 })
      const map = scaled.clone()
      map.wrapS = RepeatWrapping
      map.wrapT = RepeatWrapping
      map.repeat.set(repeatX, repeatY)
      map.anisotropy = anisotropy
      map.needsUpdate = true
      return map
    })
    diffuse.colorSpace = SRGBColorSpace
    const next = new MeshPhysicalMaterial({
      map: diffuse,
      normalMap: normal,
      roughnessMap: roughness,
      roughness: 0.34,
      metalness: 0.03,
      clearcoat: 0.45,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.1,
    })
    marbleCache.set(key, next)
    return next
  }, [sources, key, repeatX, repeatY, anisotropy, quality])
  return <primitive object={material} attach="material" />
}

/* ---------------------------------------------------------------------------
 * Any failure while building the interior (missing GLTF, bad HDR) is contained
 * here so the 3D view degrades instead of taking the whole editor down.
 * ------------------------------------------------------------------------- */
export class SceneAssetBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    if (!shelfAssetErrorLogged) {
      console.error('A mall 3D asset failed to load; using simplified geometry instead.', error)
      shelfAssetErrorLogged = true
    }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/* ---------------------------------------------------------------------------
 * Shelves: one instanced mesh per shop (multiple draw calls collapsed into one)
 * plus an instanced hit-proxy so picking still resolves a single shelf.
 * ------------------------------------------------------------------------- */
const FLOOR_FALLBACK = standard('#ded5c6', { roughness: 0.72, metalness: 0.04 })

function FallbackFloorMaterial() {
  return <primitive object={FLOOR_FALLBACK} attach="material" />
}

/* Marble loads inside its own boundary so the mall paints its first frame
 * immediately instead of waiting (blue screen) for three 1k textures. */
export function MarbleFloor(props) {
  return <SceneAssetBoundary fallback={<FallbackFloorMaterial />}>
    <Suspense fallback={<FallbackFloorMaterial />}>
      <MarbleFloorMaterial {...props} />
    </Suspense>
  </SceneAssetBoundary>
}

/* The floor the user picked: the photographed marble set, or a painted finish
 * (terrazzo, oak, travertine, slate, polished concrete). */
export function FloorFinish({ finishId = 'marble', width = 46, depth = 46, quality = 'high' }) {
  const painted = useMemo(
    () => finishId === 'marble' ? null : getFloorFinishMaterial(finishId, Math.max(1, width / 2.2), Math.max(1, depth / 2.2)),
    [finishId, width, depth],
  )
  if (!painted) return <MarbleFloor repeatX={Math.max(4, width / 2.1)} repeatY={Math.max(4, depth / 1.6)} quality={quality} />
  return <primitive object={painted} attach="material" />
}

/* ---------------------------------------------------------------------------
 * Supermarket-grade shelving: 1.3m bays of powder-coated steel with four
 * slotted decks, a price rail on the front edge and a solid back panel.
 * Merged box geometry is instanced once per shop, so a whole shop of
 * shelving stays a handful of draw calls. There are no dummy products: a bay
 * is empty until an image is scheduled onto it.
 * ------------------------------------------------------------------------- */
const BAY = { width: 1.3, height: 2.02, depth: 0.5 }
const DECK_LEVELS = [0.18, 0.72, 1.26, 1.8]

/* Light-oak gondola shelving on charcoal steel, like a supermarket run: dark
 * uprights and kick plinth, wood decks with a dark price rail and little white
 * price tickets, a slatted oak back panel and a wood header board on top. */
let woodTexture

function getWoodTexture() {
  if (woodTexture || typeof document === 'undefined') return woodTexture || null
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#d8c197'
  context.fillRect(0, 0, 512, 512)
  let seed = 29
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let index = 0; index < 260; index += 1) {
    const x = random() * 512
    context.strokeStyle = `rgba(122, 91, 55, ${0.03 + random() * 0.08})`
    context.lineWidth = 0.6 + random() * 2.2
    context.beginPath()
    context.moveTo(x, 0)
    context.bezierCurveTo(x + (random() - 0.5) * 16, 170, x + (random() - 0.5) * 20, 330, x + (random() - 0.5) * 12, 512)
    context.stroke()
  }
  for (let index = 0; index < 6; index += 1) {
    const x = 40 + random() * 430
    const y = 40 + random() * 430
    for (let radius = 2; radius < 13; radius += 2.5) {
      context.strokeStyle = `rgba(104, 72, 40, ${Math.max(0, 0.16 - radius * 0.01)})`
      context.beginPath()
      context.ellipse(x, y, radius, radius * 1.7, 0.35, 0, Math.PI * 2)
      context.stroke()
    }
  }
  woodTexture = new CanvasTexture(canvas)
  woodTexture.wrapS = RepeatWrapping
  woodTexture.wrapT = RepeatWrapping
  woodTexture.colorSpace = SRGBColorSpace
  woodTexture.anisotropy = 4
  return woodTexture
}

function buildShelfWood() {
  const parts = []
  const add = (width, height, depth, x, y, z) => {
    const geometry = new BoxGeometry(width, height, depth)
    geometry.translate(x, y, z)
    parts.push(geometry)
  }
  const { width, height, depth } = BAY
  const innerWidth = width - 0.1
  DECK_LEVELS.forEach((level) => {
    add(innerWidth, 0.03, depth - 0.05, 0, level, 0)
    add(innerWidth, 0.05, 0.018, 0, level - 0.022, depth / 2 - 0.012)
  })
  add(innerWidth, height - 0.24, 0.02, 0, (height - 0.24) / 2 + 0.12, -depth / 2 + 0.012)
  ;[-0.4, 0.4].forEach((x) => add(0.018, height - 0.24, 0.032, x, (height - 0.24) / 2 + 0.12, -depth / 2 + 0.04))
  add(width - 0.02, 0.2, 0.035, 0, height + 0.04, depth / 2 - 0.02)
  return mergeGeometries(parts)
}

function buildShelfMetal() {
  const parts = []
  const add = (width, height, depth, x, y, z) => {
    const geometry = new BoxGeometry(width, height, depth)
    geometry.translate(x, y, z)
    parts.push(geometry)
  }
  const { width, height, depth } = BAY
  ;[-1, 1].forEach((side) => {
    ;[-1, 1].forEach((edge) => add(0.05, height, 0.07, side * (width / 2 - 0.025), height / 2, edge * (depth / 2 - 0.045)))
  })
  add(width, 0.06, depth, 0, height - 0.03, 0)
  add(width - 0.04, 0.12, depth - 0.04, 0, 0.06, 0)
  DECK_LEVELS.forEach((level) => add(width - 0.09, 0.06, 0.018, 0, level - 0.055, depth / 2 - 0.008))
  return mergeGeometries(parts)
}

function buildShelfTags() {
  const parts = []
  DECK_LEVELS.forEach((level) => {
    ;[-0.34, 0, 0.34].forEach((x) => {
      const geometry = new BoxGeometry(0.085, 0.03, 0.006)
      geometry.translate(x, level - 0.055, BAY.depth / 2 + 0.004)
      parts.push(geometry)
    })
  })
  return mergeGeometries(parts)
}

const SHELF_WOOD_GEOMETRY = buildShelfWood()
const SHELF_METAL_GEOMETRY = buildShelfMetal()
const SHELF_TAG_GEOMETRY = buildShelfTags()
const SHELF_WOOD_MATERIAL = new MeshStandardMaterial({ map: getWoodTexture(), color: '#e7d4ac', roughness: 0.74, metalness: 0.02 })
const SHELF_METAL_MATERIAL = standard('#31363a', { roughness: 0.4, metalness: 0.42 })
const SHELF_TAG_MATERIAL = standard('#f7f3e8', { roughness: 0.86 })

const HIT_GEOMETRY = new BoxGeometry(1.42, HIT_HEIGHT, 0.32)
const HIT_MATERIAL = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })
const SELECT_MATERIAL = new MeshBasicMaterial({ color: '#f0c780', transparent: true, opacity: 0.55, wireframe: true })

function ShelfFieldBody({ entries, selectedShelfId, onSelect, onHover, registerHitTarget, registerPhotoTarget = null, onOpenPhoto, neon = 0 }) {
  const woodRef = useRef(null)
  const metalRef = useRef(null)
  const tagRef = useRef(null)
  const hitRef = useRef(null)
  const instanceCount = Math.max(1, entries.length)

  useLayoutEffect(() => {
    const transform = new Object3D()
    const shells = [woodRef.current, metalRef.current, tagRef.current]
    entries.forEach((entry, index) => {
      transform.position.set(entry.x, SHELF_BASE_Y, entry.z)
      transform.rotation.set(0, 0, 0)
      transform.scale.set(1, 1, 1)
      transform.updateMatrix()
      shells.forEach((mesh) => mesh?.setMatrixAt(index, transform.matrix))
      if (hitRef.current) {
        transform.position.set(entry.x, SHELF_BASE_Y + HIT_HEIGHT / 2, entry.z - 0.12)
        transform.updateMatrix()
        hitRef.current.setMatrixAt(index, transform.matrix)
      }
    })
    shells.forEach((mesh) => {
      if (!mesh) return
      mesh.count = entries.length
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    })
  }, [entries])

  useLayoutEffect(() => {
    const hit = hitRef.current
    if (!hit) return undefined
    hit.userData.shelfInfos = entries.map((entry) => entry.info)
    hit.count = entries.length
    hit.instanceMatrix.needsUpdate = true
    hit.computeBoundingSphere()
    return registerHitTarget(hit)
  }, [entries, registerHitTarget])

  const entryFor = (event) => (event.instanceId === undefined ? null : entries[event.instanceId] || null)
  const selectEntry = (event) => {
    const entry = entryFor(event)
    if (!entry) return
    event.stopPropagation()
    onSelect(entry.info)
  }
  const hoverEntry = (event) => {
    const entry = entryFor(event)
    if (!entry) return
    event.stopPropagation()
    document.body.style.cursor = 'pointer'
    onHover(entry.info)
  }
  const clearHover = () => {
    document.body.style.cursor = 'auto'
    onHover(null)
  }

  const selectedEntry = entries.find((entry) => entry.id === selectedShelfId)

  if (!entries.length) return null

  return <>
    <instancedMesh ref={woodRef} args={[SHELF_WOOD_GEOMETRY, SHELF_WOOD_MATERIAL, instanceCount]} />
    <instancedMesh ref={metalRef} args={[SHELF_METAL_GEOMETRY, SHELF_METAL_MATERIAL, instanceCount]} />
    <instancedMesh ref={tagRef} args={[SHELF_TAG_GEOMETRY, SHELF_TAG_MATERIAL, instanceCount]} />
    <instancedMesh
      ref={hitRef}
      args={[HIT_GEOMETRY, HIT_MATERIAL, instanceCount]}
      onClick={selectEntry}
      onPointerOver={hoverEntry}
      onPointerMove={hoverEntry}
      onPointerOut={clearHover}
    />
    {selectedEntry && <mesh position={[selectedEntry.x, SHELF_BASE_Y + HIT_HEIGHT / 2, selectedEntry.z]} material={SELECT_MATERIAL}>
      <boxGeometry args={[1.46, HIT_HEIGHT, 0.94]} />
    </mesh>}
    {entries.map((entry) => entry.panels.map((panel) => (
      <SceneAssetBoundary key={`${entry.id}-${panel.display.id}`} fallback={<MissingDisplay position={[entry.x, SHELF_BASE_Y, entry.z]} slot={panel.slot} neon={neon} neonIndex={entry.info.shelfNumber + panel.slot} />}>
        <Suspense fallback={null}>
          <DisplayImage
          display={panel.display}
          image={panel.image}
          slot={panel.slot}
          position={[entry.x, SHELF_BASE_Y, entry.z]}
          registerPhotoTarget={registerPhotoTarget}
          neon={neon}
          neonIndex={entry.info.shelfNumber + panel.slot}
          onOpen={onOpenPhoto ? () => onOpenPhoto({
            src: panel.image.src,
            name: panel.image.name,
            shopName: entry.info.shopName,
            aisleNumber: entry.info.aisleNumber,
            shelfNumber: entry.info.shelfNumber,
            startDate: panel.display.startDate,
            endDate: panel.display.endDate,
          }) : null}
          />
        </Suspense>
      </SceneAssetBoundary>
    )))}
  </>
}

export function ShelfField(props) {
  return <ShelfFieldBody {...props} />
}

/* ---------------------------------------------------------------------------
 * Promotional display panel on a shelf.
 *
 * A bay holds nine small panels (three columns, three decks), so an image takes
 * up part of the shelf instead of covering the whole unit and several images
 * can share one shelf.
 * ------------------------------------------------------------------------- */
const PANEL_WIDTH = 0.28
const PANEL_HEIGHT = 0.38
const PANEL_FRAME_WIDTH = 0.32
const PANEL_FRAME_HEIGHT = 0.42
const SLOT_DECK_LEVELS = [0.18, 0.72, 1.26]
const SLOT_COLUMN_X = [-0.4, 0, 0.4]

/** Local position of a panel inside a bay: x from the column, y from the deck. */
export function getShelfPanelPosition(slot) {
  const { row, column } = getSlotGrid(slot)
  const deck = SLOT_DECK_LEVELS[row] ?? SLOT_DECK_LEVELS[0]
  return [SLOT_COLUMN_X[column] ?? 0, deck + 0.228, 0.14]
}

/* One fixed panel size for every shelf, so a wide phone snapshot and a tall
 * studio poster both land as the same tidy panel. Each photo is scaled until
 * it fits inside the panel (the CSS equivalent of object-fit: contain), so a
 * portrait, landscape or panorama is shown whole on a mat instead of cropped. */
function MissingDisplay({ position, slot = 0, neon = 0, neonIndex = 0 }) {
  const [panelX, panelY, panelZ] = getShelfPanelPosition(slot)
  return <group position={position}>
    <group position={[panelX, panelY, panelZ]}>
      <mesh material={MAT.frame}><boxGeometry args={[PANEL_FRAME_WIDTH, PANEL_FRAME_HEIGHT, 0.028]} /></mesh>
      <NeonFrame width={PANEL_FRAME_WIDTH + 0.012} height={PANEL_FRAME_HEIGHT + 0.012} thickness={0.011} color={neonColorFor(neonIndex)} level={neon} z={0.012} />
      <mesh position={[0, 0, 0.018]} material={MAT.dark}><boxGeometry args={[PANEL_WIDTH + 0.016, PANEL_HEIGHT + 0.016, 0.012]} /></mesh>
      <mesh position={[0, 0, 0.038]} renderOrder={1}><planeGeometry args={[PANEL_WIDTH, PANEL_HEIGHT]} /><meshStandardMaterial color="#d9d3c4" roughness={0.9} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} /></mesh>
      <mesh position={[0, 0.03, 0.046]} renderOrder={2}><planeGeometry args={[PANEL_WIDTH * 0.52, 0.014]} /><meshBasicMaterial color="#a49c8b" polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} /></mesh>
      <mesh position={[0, -0.02, 0.046]} renderOrder={2}><planeGeometry args={[PANEL_WIDTH * 0.3, 0.01]} /><meshBasicMaterial color="#b6ae9d" polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} /></mesh>
    </group>
  </group>
}

export function DisplayImage({ display, image, position = [0, 0, 0], slot = 0, onOpen = null, registerPhotoTarget = null, neon = 0, neonIndex = 0 }) {
  const texture = useLoader(TextureLoader, image.src)
  const photoRef = useRef(null)
  useLayoutEffect(() => {
    const mesh = photoRef.current
    if (!mesh) return
    mesh.userData.photoName = image.name || 'Scheduled photo'
    mesh.userData.onOpen = onOpen || null
  })
  useEffect(() => {
    if (!registerPhotoTarget || !photoRef.current) return undefined
    return registerPhotoTarget(photoRef.current)
  }, [registerPhotoTarget])
  const imageAspect = (image.width || 1) / (image.height || 1)
  const [panelX, panelY, panelZ] = getShelfPanelPosition(slot)
  /* The photo plane shrinks to the picture's own shape, so a portrait or a
     panorama is drawn whole and centred on the panel's mat. The panel itself
     never changes size, so one image can never push another out of place. */
  const [photoWidth, photoHeight] = useMemo(() => {
    const frameAspect = PANEL_WIDTH / PANEL_HEIGHT
    if (!Number.isFinite(imageAspect) || imageAspect <= 0) return [PANEL_WIDTH, PANEL_HEIGHT]
    if (imageAspect >= frameAspect) return [PANEL_WIDTH, PANEL_WIDTH / imageAspect]
    return [PANEL_HEIGHT * imageAspect, PANEL_HEIGHT]
  }, [imageAspect])
  useEffect(() => {
    texture.wrapS = ClampToEdgeWrapping
    texture.wrapT = ClampToEdgeWrapping
    texture.repeat.set(1, 1)
    texture.offset.set(0, 0)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 4
    texture.needsUpdate = true
  }, [texture])
  return <group position={position}>
    <group position={[panelX, panelY, panelZ]}>
      <mesh material={MAT.frame}>
        <boxGeometry args={[PANEL_FRAME_WIDTH, PANEL_FRAME_HEIGHT, 0.028]} />
      </mesh>
      <NeonFrame width={PANEL_FRAME_WIDTH + 0.012} height={PANEL_FRAME_HEIGHT + 0.012} thickness={0.011} color={neonColorFor(neonIndex)} level={neon} z={0.012} />
      <mesh position={[0, 0, 0.018]} material={MAT.dark}>
        <boxGeometry args={[PANEL_WIDTH + 0.016, PANEL_HEIGHT + 0.016, 0.012]} />
      </mesh>
      {/* Mat board behind the photo, so a narrow or wide picture reads as a
          framed print rather than a floating strip. */}
      <mesh position={[0, 0, 0.036]} renderOrder={1} material={MAT.mat}>
        <planeGeometry args={[PANEL_WIDTH, PANEL_HEIGHT]} />
      </mesh>
      <mesh
        ref={photoRef}
        position={[0, 0, 0.04]}
        onClick={(event) => { event.stopPropagation(); onOpen?.() }}
        onPointerOver={(event) => { if (!onOpen) return; event.stopPropagation(); document.body.style.cursor = 'zoom-in' }}
        onPointerOut={() => { document.body.style.cursor = 'auto' }}
      >
        <planeGeometry args={[photoWidth, photoHeight]} />
        {/* A photo sits a few millimetres off its backing and is drawn with a
            depth bias, so it can never shimmer or flicker through the panel. */}
        <meshBasicMaterial map={texture} toneMapped={false} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
      </mesh>
      <mesh position={[0, -PANEL_FRAME_HEIGHT / 2 - 0.008, -0.02]} material={MAT.metal}>
        <boxGeometry args={[0.16, 0.018, 0.1]} />
      </mesh>
      <mesh userData={{ displayId: display.id }} position={[0, 0, 0.05]} visible={false}>
        <planeGeometry args={[PANEL_WIDTH, PANEL_HEIGHT]} />
        <meshBasicMaterial transparent opacity={0} />
      </mesh>
    </group>
  </group>
}

/* ---------------------------------------------------------------------------
 * Signage
 * ------------------------------------------------------------------------- */
function useSignTexture({ title, subtitle, accent }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 256
    const context = canvas.getContext('2d')
    context.fillStyle = '#1b282e'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = accent
    context.fillRect(0, 236, canvas.width, 10)
    context.fillStyle = '#fdf6e7'
    context.font = '700 92px "DM Sans", Arial, sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(title.toUpperCase(), 512, subtitle ? 104 : 128, 940)
    if (subtitle) {
      context.fillStyle = accent
      context.font = '500 38px "DM Sans", Arial, sans-serif'
      context.fillText(subtitle.toUpperCase(), 512, 180, 940)
    }
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    return map
  }, [accent, subtitle, title])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

export function ShopSign({ name, accent, subtitle, width = 5.4, neon = 0 }) {
  const texture = useSignTexture({ title: name, subtitle, accent })
  const height = width * 0.25
  return <group>
    <mesh position={[0, 0, -0.07]} material={MAT.dark}>
      <boxGeometry args={[width + 0.24, height + 0.24, 0.14]} />
    </mesh>
    <mesh position={[0, 0, 0.012]} renderOrder={1}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} toneMapped={false} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
    </mesh>
    <mesh position={[0, -height / 2 - 0.14, 0.04]} material={neon > 0.05 ? getNeonMaterial(accent, neon) : MAT.light}>
      <boxGeometry args={[width * 0.94, 0.05, 0.06]} />
    </mesh>
  </group>
}

/* ---------------------------------------------------------------------------
 * A shop: marble floor, glazed storefront on the corridor side, lit interior
 * ceiling, and instanced shelving.
 * ------------------------------------------------------------------------- */
export function Shop({ project, shop, position, selectedShelfId, onSelectShelf, onHoverShelf, registerHitTarget, registerPhotoTarget = null, displaysByShelf, imagesById, quality, showCeiling = true, onOpenPhoto = null, onPickWall = null, neon = 0 }) {
  const depth = shopDepth(shop)
  const halfDepth = depth / 2
  const shopIndex = project.shops.findIndex((item) => item.id === shop.id)
  const accent = shopAccents[((shopIndex % shopAccents.length) + shopAccents.length) % shopAccents.length]
  const accentMat = accentMaterial(accent)
  const corridorSide = position[0] < 0 ? 1 : -1
  const facadeX = corridorSide * SHOP_FACADE_X
  const backX = -facadeX
  const floor = (project.floors || []).find((item) => item.id === shop.floorId)
  const glassSpan = halfDepth - SHOP_ENTRY_HALF_WIDTH - 0.06
  const backFinish = getWallFinishId(project.design, 'shopBack')
  const endFinish = getWallFinishId(project.design, 'shopEnds')
  const floorFinishId = project.design?.floorFinishId || 'marble'
  /* Walls are clickable in the editor so a finish can be picked per surface. */
  const pickable = (surface) => onPickWall ? {
    onClick: (event) => { event.stopPropagation(); onPickWall(surface, event) },
    onPointerOver: (event) => { event.stopPropagation(); if (typeof document !== 'undefined') document.body.style.cursor = 'pointer' },
    onPointerOut: () => { if (typeof document !== 'undefined') document.body.style.cursor = '' },
  } : {}

  const entries = useMemo(() => shop.aisles.flatMap((aisle, aisleIndex) => {
    const aisleZ = getAisleLocalZ(aisleIndex, shop.aisles.length)
    return aisle.shelves.map((shelf, shelfIndex) => {
      const shelfX = getShelfLocalX(shelfIndex, aisle.shelves.length)
      const id = `${shop.id}-aisle-${aisle.number}-shelf-${shelf.number}`
      const displays = displaysByShelf.get(id) || []
      const panels = displays.flatMap((display) => {
        const image = imagesById.get(display.imageId)
        return image ? [{ display, image, slot: normalizeSlot(display.slot) }] : []
      })
      return {
        id,
        x: shelfX,
        z: aisleZ,
        panels,
        info: {
          ...shelf,
          id,
          shopId: shop.id,
          shopName: shop.name,
          aisleNumber: aisle.number,
          shelfNumber: shelf.number,
          worldPosition: [position[0] + shelfX, position[1], position[2] + aisleZ],
        },
      }
    })
  }), [displaysByShelf, imagesById, position, shop])

  return <group position={position}>
    <mesh position={[0, 0.09, 0]} receiveShadow>
      <boxGeometry args={[8.8, 0.18, depth]} />
      <FloorFinish finishId={floorFinishId} width={8.8} depth={depth} quality={quality} />
    </mesh>

    {/* ceiling, perimeter light coves, track spots and a warm wash */}
    {showCeiling && <>
      <mesh position={[0, 3.48, 0]} material={MAT.plaster}>
        <boxGeometry args={[8.8, 0.24, depth]} />
      </mesh>
      {/* recessed shadow gap around the ceiling perimeter */}
      <mesh position={[0, 3.35, 0]} material={MAT.dark}>
        <boxGeometry args={[8.5, 0.03, depth - 0.3]} />
      </mesh>
      {[-2.2, 0, 2.2].map((x) => <mesh key={x} position={[x, 3.32, 0]} material={MAT.lightCool}>
        <boxGeometry args={[0.44, 0.06, Math.max(1, depth - 2.4)]} />
      </mesh>)}
      <mesh position={[facadeX - corridorSide * 0.35, 3.3, 0]} material={MAT.light}>
        <boxGeometry args={[0.06, 0.05, Math.max(1, depth - 1.2)]} />
      </mesh>
      {quality !== 'low' && [-2.4, 2.4].map((z) => <group key={`track-${z}`}>
        <mesh position={[0.4, 3.33, z]} material={MAT.dark}>
          <boxGeometry args={[1.9, 0.06, 0.08]} />
        </mesh>
        {[-0.7, 0, 0.7].map((x) => <mesh key={x} position={[x, 3.27, z]} material={MAT.light}>
          <cylinderGeometry args={[0.07, 0.09, 0.12, 10]} />
        </mesh>)}
      </group>)}
      <pointLight position={[0, 2.95, 0]} intensity={quality === 'low' ? 10 : quality === 'medium' ? 12 : 14} distance={Math.max(8, depth * 0.7)} decay={2} color="#fff0d4" />
    </>}

    {/* back wall finished in the selected wallpaper, with an accent skirting */}
    <mesh position={[backX, 1.62, 0]} material={MAT.plasterWarm}>
      <boxGeometry args={[0.18, 3.24, depth]} />
    </mesh>
    <mesh position={[backX + corridorSide * 0.095, 1.62, 0]} rotation={[0, corridorSide > 0 ? Math.PI / 2 : -Math.PI / 2, 0]} material={getWallpaperMaterial(backFinish, depth / 2.8, 3.24 / 2.8)} {...pickable('shopBack')}>
      <planeGeometry args={[depth, 3.24]} />
    </mesh>
    <mesh position={[backX + corridorSide * 0.11, 0.14, 0]} material={accentMat}>
      <boxGeometry args={[0.04, 0.2, depth - 0.1]} />
    </mesh>

    {/* end walls */}
    {[-1, 1].map((side) => <group key={side}>
      <mesh position={[0, 1.62, side * halfDepth]} material={MAT.plaster}>
        <boxGeometry args={[8.8, 3.24, 0.16]} />
      </mesh>
      <mesh position={[0, 1.62, side * (halfDepth - 0.075)]} rotation={[0, side > 0 ? Math.PI : 0, 0]} material={getWallpaperMaterial(endFinish, 3.1, 1.16)} {...pickable('shopEnds')}>
        <planeGeometry args={[8.8, 3.24]} />
      </mesh>
    </group>)}

    {/* storefront: stone plinth, aluminium-framed glazing either side of an automatic sliding entrance */}
    <mesh position={[facadeX, 0.12, 0]} material={MAT.stone}>
      <boxGeometry args={[0.3, 0.24, depth]} />
    </mesh>
    <mesh position={[facadeX, 0.27, 0]} material={MAT.frame}>
      <boxGeometry args={[0.2, 0.05, depth]} />
    </mesh>
    {[-1, 1].map((side) => {
      const centerZ = side * (SHOP_ENTRY_HALF_WIDTH + glassSpan / 2)
      return <group key={side}>
        <mesh position={[facadeX, 1.68, centerZ]} material={MAT.storeGlass}>
          <boxGeometry args={[0.04, 2.62, glassSpan]} />
        </mesh>
        <mesh position={[facadeX, 0.42, centerZ]} material={MAT.frame}>
          <boxGeometry args={[0.12, 0.1, glassSpan]} />
        </mesh>
        <mesh position={[facadeX, 2.98, centerZ]} material={MAT.frame}>
          <boxGeometry args={[0.12, 0.1, glassSpan]} />
        </mesh>
        <mesh position={[facadeX, 1.7, centerZ + side * (glassSpan / 2 - 0.02)]} material={MAT.frame}>
          <boxGeometry args={[0.12, 2.66, 0.08]} />
        </mesh>
        <mesh position={[facadeX, 1.7, centerZ - side * (glassSpan / 2 - 0.02)]} material={MAT.frame}>
          <boxGeometry args={[0.12, 2.66, 0.08]} />
        </mesh>
        <mesh position={[facadeX + corridorSide * -0.16, 0.8, centerZ]} material={MAT.stone}>
          <boxGeometry args={[0.14, 0.62, Math.max(0.6, glassSpan - 0.4)]} />
        </mesh>
      </group>
    })}

    {/* full-width header band, canopy light strip and motion sensor over the doors */}
    <mesh position={[facadeX, 3.0, 0]} material={MAT.frame}>
      <boxGeometry args={[0.28, 0.42, depth]} />
    </mesh>
    <mesh position={[facadeX + corridorSide * 0.62, 2.86, 0]} material={MAT.stone}>
      <boxGeometry args={[1.24, 0.12, depth - 0.6]} />
    </mesh>
    <mesh position={[facadeX + corridorSide * 0.62, 2.79, 0]} material={MAT.light}>
      <boxGeometry args={[0.94, 0.03, depth - 1.1]} />
    </mesh>
    <mesh position={[facadeX + corridorSide * 0.17, 2.76, 0]} material={MAT.dark}>
      <boxGeometry args={[0.07, 0.09, 1.15]} />
    </mesh>
    <mesh position={[facadeX + corridorSide * 0.2, 2.76, 0]} material={MAT.light}>
      <boxGeometry args={[0.02, 0.03, 0.1]} />
    </mesh>

    {/* automatic sliding doors: glazed aluminium leaves that part as you walk up */}
    <group position={[facadeX + corridorSide * 0.06, 0, 0]} rotation={[0, corridorSide * Math.PI / 2, 0]}>
      <SlidingDoors
        width={SHOP_ENTRY_HALF_WIDTH * 2}
        height={2.52}
        openDistance={5.2}
        glassMaterial={MAT.storeGlass}
        frameMaterial={MAT.frame}
        metalMaterial={MAT.metal}
        darkMaterial={MAT.dark}
        accent={accent}
        neon={neon}
        jambs={false}
        threshold={false}
      />
    </group>
    <mesh position={[facadeX + corridorSide * -0.42, 0.2, 0]} material={MAT.dark}>
      <boxGeometry args={[1.0, 0.03, SHOP_ENTRY_HALF_WIDTH * 2 - 0.12]} />
    </mesh>
    {[-SHOP_ENTRY_HALF_WIDTH, SHOP_ENTRY_HALF_WIDTH].map((z) => <mesh key={z} position={[facadeX, 1.6, z]} material={MAT.frame}>
      <boxGeometry args={[0.2, 2.72, 0.07]} />
    </mesh>)}
    <mesh position={[facadeX, 2.92, 0]} material={MAT.frame}>
      <boxGeometry args={[0.2, 0.12, SHOP_ENTRY_HALF_WIDTH * 2]} />
    </mesh>

    {/* illuminated shop sign on the corridor facade */}
    <group position={[facadeX + corridorSide * 1.02, 4.05, 0]} rotation={[0, corridorSide > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
      <ShopSign name={shop.name} accent={accent} subtitle={floor?.name || 'Retail'} width={Math.min(5.6, depth - 2)} neon={neon} />
    </group>

    {/* after dark the shopfront gets its own RGB neon: one tube under the canopy,
        two vertical tubes at the entrance and a wash light on the corridor */}
    <mesh position={[facadeX + corridorSide * 0.66, 2.72, 0]} material={getNeonMaterial(neon > 0.05 ? accent : '#3a4046', Math.max(0.01, neon))}>
      <boxGeometry args={[0.045, 0.03, Math.max(1, depth - 1.0)]} />
    </mesh>
    {[-1, 1].map((side) => <mesh key={`neon-jamb-${side}`} position={[facadeX + corridorSide * 0.02, 1.55, side * (SHOP_ENTRY_HALF_WIDTH + 0.08)]} material={getNeonMaterial(neonColorFor(shopIndex + side), neon)}>
      <boxGeometry args={[0.04, 2.5, 0.04]} />
    </mesh>)}
    {neon > 0.15 && quality !== 'low' && <pointLight position={[facadeX + corridorSide * 0.8, 2.35, 0]} intensity={neon * 7} distance={7.5} decay={2} color={accent} />}

    {/* accent pilasters at the shop ends */}
    {[-1, 1].map((side) => <mesh key={side} position={[facadeX + corridorSide * -0.1, 1.6, side * (halfDepth - 0.3)]} material={accentMat}>
      <boxGeometry args={[0.18, 3, 0.3]} />
    </mesh>)}

    <ShelfField
      entries={entries}
      selectedShelfId={selectedShelfId}
      onSelect={onSelectShelf}
      onHover={onHoverShelf}
      registerHitTarget={registerHitTarget}
      registerPhotoTarget={registerPhotoTarget}
      onOpenPhoto={onOpenPhoto}
      neon={neon}
    />
  </group>
}

/* ---------------------------------------------------------------------------
 * Structural shell: floor, skylight, balconies, fascia bands, entrance.
 * ------------------------------------------------------------------------- */
export function MallShell({ project, floors, mallLength, showRoof, night = false, onPickWall = null, quality = 'high', neon = 0 }) {
  const centerZ = mallLength / 2 - 10
  const corridorFinish = getWallFinishId(project.design, 'corridor')
  const atriumFinish = getWallFinishId(project.design, 'atrium')
  const floorFinishId = project.design?.floorFinishId || 'marble'
  const pickable = (surface) => onPickWall ? {
    onClick: (event) => { event.stopPropagation(); onPickWall(surface, event) },
    onPointerOver: (event) => { event.stopPropagation(); if (typeof document !== 'undefined') document.body.style.cursor = 'pointer' },
    onPointerOut: () => { if (typeof document !== 'undefined') document.body.style.cursor = '' },
  } : {}
  const floorCount = Math.max(1, floors.length)
  const skylightY = (floorCount - 1) * FLOOR_HEIGHT + 4.5
  const mullionCount = Math.max(3, Math.round(mallLength / 5))

  return <>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, centerZ]} receiveShadow>
      <planeGeometry args={[46, mallLength]} />
      <FloorFinish finishId={floorFinishId} width={46} depth={mallLength} quality={quality} />
    </mesh>
    {[-4.35, 4.35].map((x) => <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.004, centerZ]} material={MAT.inlay}>
      <planeGeometry args={[0.42, mallLength]} />
    </mesh>)}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, -6.5]} material={MAT.inlay}>
      <ringGeometry args={[2.5, 3.1, 40]} />
    </mesh>

    {/* upper floors: walkway slab, edge fascia, glass balustrade, handrail */}
    {floors.slice(1).map((floor, index) => {
      const y = (index + 1) * FLOOR_HEIGHT
      /* The galleries now use the glass lift instead of escalators, so the
       * balustrade runs unbroken around the atrium. */
      const mallStart = centerZ - mallLength / 2
      const mallEnd = centerZ + mallLength / 2
      return <group key={floor.id}>
        {[-1, 1].map((side) => <group key={side}>
          {side === 1
            ? <BalconySlab y={y} centerZ={centerZ} mallLength={mallLength} />
            : <mesh position={[side * 11, y, centerZ]} receiveShadow material={MAT.stone}>
              <boxGeometry args={[15, 0.28, mallLength]} />
            </mesh>}
          <mesh position={[side * CORRIDOR_EDGE, y - 0.32, centerZ]} material={MAT.concrete}>
            <boxGeometry args={[0.24, 0.44, mallLength]} />
          </mesh>
          <mesh position={[side * CORRIDOR_EDGE, y - 0.58, centerZ]} material={MAT.light}>
            <boxGeometry args={[0.06, 0.05, mallLength]} />
          </mesh>
          <group>
            <mesh position={[side * CORRIDOR_EDGE, y + 0.58, centerZ]} material={MAT.balustrade}>
              <boxGeometry args={[0.05, 1.06, mallEnd - mallStart]} />
            </mesh>
            <mesh position={[side * CORRIDOR_EDGE, y + 1.16, centerZ]} material={MAT.bronze}>
              <boxGeometry args={[0.13, 0.08, mallEnd - mallStart]} />
            </mesh>
          </group>
        </group>)}
      </group>
    })}

    {/* fascia band closing the gap above each shop */}
    {project.shops.map((shop) => {
      const [x, y, z] = getShopWorldPosition(project, shop)
      const side = x < 0 ? -1 : 1
      const depth = shopDepth(shop)
      return <group key={`fascia-${shop.id}`}>
        <mesh position={[side * 6.14, y + 4.16, z]} material={MAT.plaster}>
          <boxGeometry args={[0.3, 1.86, depth + 0.4]} />
        </mesh>
        <mesh position={[side * 6.0, y + 3.32, z]} material={MAT.dark}>
          <boxGeometry args={[0.16, 0.16, depth + 0.4]} />
        </mesh>
        <mesh position={[side * 5.975, y + 4.16, z]} rotation={[0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0]} material={getWallpaperMaterial(corridorFinish, (depth + 0.4) / 2.8, 0.66)} {...pickable('corridor')}>
          <planeGeometry args={[depth + 0.4, 1.86]} />
        </mesh>
      </group>
    })}

    {/* roof + skylight over the atrium */}
    {showRoof && <>
      <mesh position={[0, skylightY, centerZ]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[7.2, mallLength]} />
        <meshStandardMaterial
          color={night ? '#141d2c' : '#eef8ff'}
          emissive={new Color(night ? '#0b1322' : '#dcecff')}
          emissiveIntensity={night ? 0.22 : 0.85}
          roughness={0.9}
          side={DoubleSide}
        />
      </mesh>
      {Array.from({ length: mullionCount }, (_, index) => <mesh key={`mullion-${index}`} position={[0, skylightY - 0.09, -10 + index * 5]} material={MAT.metal}>
        <boxGeometry args={[7.4, 0.11, 0.11]} />
      </mesh>)}
      {[-3.4, 0, 3.4].map((x) => <mesh key={`beam-${x}`} position={[x, skylightY - 0.1, centerZ]} material={MAT.metal}>
        <boxGeometry args={[0.13, 0.13, mallLength]} />
      </mesh>)}
      {[-1, 1].map((side) => <mesh key={`deck-${side}`} position={[side * 12.5, skylightY, centerZ]} material={MAT.plaster}>
        <boxGeometry args={[18, 0.3, mallLength]} />
      </mesh>)}
    </>}

    {/* entrance facade with an automatic sliding-door bank */}
    <group position={[0, 0, -10]}>
      <mesh position={[0, 4.6, 0]} material={MAT.plaster}>
        <boxGeometry args={[12.4, 0.8, 0.4]} />
      </mesh>
      {[-1, 1].map((side) => <group key={side}>
        <mesh position={[side * 3.95, 1.9, 0]} material={MAT.storeGlass}>
          <boxGeometry args={[4.3, 3.6, 0.05]} />
        </mesh>
        <mesh position={[side * 3.95, 0.16, 0]} material={MAT.frame}>
          <boxGeometry args={[4.4, 0.12, 0.16]} />
        </mesh>
        <mesh position={[side * 3.95, 3.66, 0]} material={MAT.frame}>
          <boxGeometry args={[4.4, 0.12, 0.16]} />
        </mesh>
        <mesh position={[side * 1.79, 1.9, 0.02]} material={MAT.frame}>
          <boxGeometry args={[0.14, 3.8, 0.16]} />
        </mesh>
        <mesh position={[side * 6.16, 1.9, 0.02]} material={MAT.frame}>
          <boxGeometry args={[0.14, 3.8, 0.16]} />
        </mesh>
      </group>)}
      <group position={[0, 0, 0.05]}>
        <SlidingDoors
          width={3.44}
          height={3.5}
          openDistance={7.5}
          glassMaterial={MAT.storeGlass}
          frameMaterial={MAT.frame}
          metalMaterial={MAT.metal}
          darkMaterial={MAT.dark}
          accent="#22e7ff"
          neon={neon}
          jambs={false}
          threshold
        />
      </group>
      <mesh position={[0, 3.3, 0.12]} material={MAT.dark}>
        <boxGeometry args={[1.0, 0.1, 0.1]} />
      </mesh>
      <mesh position={[0, 3.3, 0.18]} material={MAT.light}>
        <boxGeometry args={[0.14, 0.035, 0.02]} />
      </mesh>
      <mesh position={[0, 3.62, 0.14]} material={MAT.dark}>
        <boxGeometry args={[6.4, 0.54, 0.12]} />
      </mesh>
      <mesh position={[0, 3.62, 0.22]} material={MAT.light}>
        <boxGeometry args={[5.9, 0.06, 0.04]} />
      </mesh>
      {/* RGB neon outline over the mall entrance, cyan across and pink down */}
      <mesh position={[0, 3.74, 0.24]} material={getNeonMaterial('#22e7ff', neon)}>
        <boxGeometry args={[6.4, 0.045, 0.045]} />
      </mesh>
      {[-3.2, 3.2].map((x) => <mesh key={`entry-neon-${x}`} position={[x, 1.95, 0.24]} material={getNeonMaterial('#ff2f92', neon)}>
        <boxGeometry args={[0.045, 3.62, 0.045]} />
      </mesh>)}
      {neon > 0.15 && <pointLight position={[0, 3.15, 2.4]} intensity={neon * 9} distance={10} decay={2} color="#9fe4ff" />}
    </group>

    {/* full-height curtain wall either side of the entrance: the mall is
        sealed from the inside too, not just when the outside envelope is on */}
    {[-1, 1].map((side) => {
      const inner = 6.2
      const outer = 22.8
      const width = outer - inner
      const centerX = side * (inner + width / 2)
      return <group key={`front-wing-${side}`}>
        <mesh position={[centerX, skylightY / 2, -10.02]} material={MAT.storeGlass}>
          <boxGeometry args={[width, skylightY, 0.07]} />
        </mesh>
        <mesh position={[centerX, 0.46, -9.98]} material={MAT.stone}>
          <boxGeometry args={[width, 0.92, 0.3]} />
        </mesh>
        <mesh position={[centerX, skylightY - 0.18, -9.98]} material={MAT.frame}>
          <boxGeometry args={[width, 0.36, 0.24]} />
        </mesh>
        {Array.from({ length: Math.max(3, Math.round(width / 2.2)) }, (_, index) => {
          const x = side * (inner + 1.1 + index * (width - 2.2) / Math.max(1, Math.max(3, Math.round(width / 2.2)) - 1))
          return <mesh key={`front-mullion-${side}-${index}`} position={[x, skylightY / 2, -9.96]} material={MAT.frame}>
            <boxGeometry args={[0.11, skylightY, 0.18]} />
          </mesh>
        })}
        {Array.from({ length: floorCount }, (_, index) => (index + 1) * FLOOR_HEIGHT).filter((y) => y < skylightY - 0.4).map((y) => <mesh key={`front-band-${side}-${y}`} position={[centerX, y, -9.95]} material={MAT.stone}>
          <boxGeometry args={[width, 0.38, 0.3]} />
        </mesh>)}
      </group>
    })}
    {[-1, 1].map((side) => <mesh key={`side-wall-${side}`} position={[side * 22.82, skylightY / 2, centerZ]} material={MAT.plaster} receiveShadow>
      <boxGeometry args={[0.32, skylightY, mallLength]} />
    </mesh>)}

    {/* far end wall, finished in the selected wallpaper, now full width */}
    <mesh position={[0, skylightY / 2, mallLength - 10]} material={MAT.plasterWarm} receiveShadow>
      <boxGeometry args={[45.6, skylightY, 0.36]} />
    </mesh>
    <mesh position={[0, 2.6, mallLength - 10.19]} rotation={[0, Math.PI, 0]} material={getWallpaperMaterial(atriumFinish, 4.4, 1.86)} {...pickable('atrium')}>
      <planeGeometry args={[12.4, 5.2]} />
    </mesh>
    <mesh position={[0, 2.4, mallLength - 10.15]} material={MAT.inlay}>
      <boxGeometry args={[6.4, 2.6, 0.06]} />
    </mesh>
  </>
}

/* ---------------------------------------------------------------------------
 * The upper-floor slab, with a notch cut out of it for the lift shaft.
 * ------------------------------------------------------------------------- */
function BalconySlab({ y, centerZ, mallLength }) {
  const notchFront = -10
  const notchBack = ELEVATOR.z + ELEVATOR.half + 0.16
  const notchLeft = ELEVATOR.x - ELEVATOR.half - 0.16
  const notchRight = ELEVATOR.x + ELEVATOR.half + 0.16
  const backDepth = mallLength - 10 - notchBack
  const frontDepth = notchBack - notchFront
  return <group>
    {/* behind the lift */}
    <mesh position={[11, y, notchBack + backDepth / 2]} receiveShadow material={MAT.stone}>
      <boxGeometry args={[15, 0.28, backDepth]} />
    </mesh>
    {/* outboard of the lift, towards the shop fronts */}
    <mesh position={[(notchRight + 18.5) / 2, y, notchFront + frontDepth / 2]} receiveShadow material={MAT.stone}>
      <boxGeometry args={[18.5 - notchRight, 0.28, frontDepth]} />
    </mesh>
    {/* inboard strip between the atrium edge and the shaft */}
    <mesh position={[(3.5 + notchLeft) / 2, y, notchFront + frontDepth / 2]} receiveShadow material={MAT.stone}>
      <boxGeometry args={[notchLeft - 3.5, 0.28, frontDepth]} />
    </mesh>
  </group>
}

/* ---------------------------------------------------------------------------
 * A scenic glass lift: the shaft is glazed on all four sides so riders watch
 * the mall, the entrance and the village outside as the cab travels.
 * ------------------------------------------------------------------------- */
/* A real lift button: a lit floor number inside a bronze bezel. The invisible
 * hit proxy is what the centre reticle raycast aims at, so the button works
 * while the mouse is locked. */
function LiftButton({ floor, index, count, current, registerLiftTarget }) {
  const hit = useRef(null)
  useEffect(() => {
    const mesh = hit.current
    if (!mesh || !registerLiftTarget) return undefined
    mesh.userData.floorId = floor.id
    mesh.userData.floorName = floor.name
    return registerLiftTarget(mesh)
  }, [floor.id, floor.name, registerLiftTarget])
  /* Higher floors sit above lower ones, as they do on a real lift panel. */
  return <group position={[0, (index - (count - 1) / 2) * 0.16, 0]}>
    <mesh ref={hit}>
      <boxGeometry args={[0.28, 0.2, 0.04]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
    </mesh>
    <mesh position={[0, 0, -0.006]} material={MAT.bronze}>
      <boxGeometry args={[0.24, 0.16, 0.024]} />
    </mesh>
    <mesh position={[0, 0, 0.012]}>
      <boxGeometry args={[0.14, 0.085, 0.012]} />
      <meshStandardMaterial color="#1c2329" emissive={new Color(current ? '#3dff8b' : '#ffb45c')} emissiveIntensity={current ? 2.2 : 0.7} roughness={0.36} metalness={0.25} toneMapped={false} />
    </mesh>
    <mesh position={[0, 0, 0.02]} material={MAT.bronze}>
      <boxGeometry args={[0.055, 0.012, 0.006]} />
    </mesh>
  </group>
}

const liftLabelCache = new Map()
function liftLabelTexture(index) {
  if (typeof document === 'undefined') return null
  const key = `lift-floor-${index}`
  if (liftLabelCache.has(key)) return liftLabelCache.get(key)
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#10161c'
  context.fillRect(0, 0, 256, 64)
  context.fillStyle = '#ffc46b'
  context.font = '700 42px "DM Sans", Arial, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(String(index + 1).padStart(2, '0'), 128, 34)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  liftLabelCache.set(key, texture)
  return texture
}

export function GlassElevator({ floors, floorId, quality = 'high', night = false, registerLiftTarget = null }) {
  const cab = useRef(null)
  const cabDoorLeft = useRef(null)
  const cabDoorRight = useRef(null)
  const cabOpening = useRef(0)
  const motion = useRef({ from: 0, to: 0, t: 1 })
  const floorIndex = Math.max(0, floors.findIndex((floor) => floor.id === floorId))
  const topFloor = Math.max(1, floors.length - 1) * FLOOR_HEIGHT
  const shaftHeight = topFloor + 3.6
  const half = ELEVATOR.half
  const cabHalf = ELEVATOR.cabHalf
  const label = liftLabelTexture(floorIndex)

  useEffect(() => {
    if (!cab.current) return
    const target = floorIndex * FLOOR_HEIGHT + 0.02
    const current = cab.current.position.y
    if (Math.abs(current - target) < 0.01) {
      motion.current = { from: target, to: target, t: 1 }
      return
    }
    motion.current = { from: current, to: target, t: 0 }
  }, [floorIndex])

  useFrame((_, delta) => {
    if (!cab.current) return
    const target = floorIndex * FLOOR_HEIGHT + 0.02
    const journey = motion.current
    if (journey.t < 1) {
      journey.t = Math.min(1, journey.t + Math.min(delta, 0.05) / LIFT_TRAVEL_SECONDS)
      /* Smooth acceleration and braking, like a traction lift. */
      const eased = journey.t * journey.t * (3 - 2 * journey.t)
      cab.current.position.y = journey.from + (journey.to - journey.from) * eased
    }
    /* Doors only part once the cab has settled at a landing, exactly like a
        real automatic lift, and close the moment it starts to move. */
    const settled = journey.t >= 1 && Math.abs(cab.current.position.y - target) < 0.04
    cabOpening.current += ((settled ? 1 : 0) - cabOpening.current) * Math.min(1, delta * (settled ? 2.4 : 7))
    if (cabDoorLeft.current) cabDoorLeft.current.position.x = -0.44 - cabOpening.current * 0.5
    if (cabDoorRight.current) cabDoorRight.current.position.x = 0.44 + cabOpening.current * 0.5
  })

  if (floors.length < 2) return null

  return <group position={[ELEVATOR.x, 0, ELEVATOR.z]}>
    {/* kerb and machine-room cap */}
    <mesh position={[0, 0.06, 0]} material={MAT.stone} castShadow>
      <boxGeometry args={[half * 2 + 0.2, 0.12, half * 2 + 0.2]} />
    </mesh>
    <mesh position={[0, shaftHeight, 0]} material={MAT.frame}>
      <boxGeometry args={[half * 2 + 0.24, 0.16, half * 2 + 0.24]} />
    </mesh>
    <mesh position={[0, shaftHeight - 0.14, 0]} material={MAT.light}>
      <boxGeometry args={[half * 2 - 0.3, 0.04, half * 2 - 0.3]} />
    </mesh>

    {/* corner posts and guide rails */}
    {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([sideX, sideZ]) => <mesh key={`post-${sideX}-${sideZ}`} position={[sideX * (half - 0.06), shaftHeight / 2, sideZ * (half - 0.06)]} material={MAT.frame}>
      <boxGeometry args={[0.12, shaftHeight, 0.12]} />
    </mesh>)}

    {/* glazing on all four sides */}
    {[-1, 1].map((side) => <group key={`glass-${side}`}>
      <mesh position={[0, shaftHeight / 2, side * (half - 0.02)]} material={MAT.glass}>
        <boxGeometry args={[half * 2 - 0.18, shaftHeight - 0.28, 0.04]} />
      </mesh>
      <mesh position={[side * (half - 0.02), shaftHeight / 2, 0]} material={MAT.glass}>
        <boxGeometry args={[0.04, shaftHeight - 0.28, half * 2 - 0.18]} />
      </mesh>
    </group>)}

    {/* landing sills, call button and lift sign */}
    {floors.map((floor, index) => <group key={`landing-${floor.id}`}>
      <mesh position={[0, index * FLOOR_HEIGHT + 0.03, half + 0.16]} material={MAT.metal}>
        <boxGeometry args={[half * 2 - 0.1, 0.06, 0.34]} />
      </mesh>
    </group>)}
    <mesh position={[half * 0.45, 1.25, half + 0.02]} material={MAT.dark}>
      <boxGeometry args={[0.18, 0.3, 0.05]} />
    </mesh>
    <mesh position={[half * 0.45, 1.32, half + 0.05]} material={night ? MAT.light : MAT.bronze}>
      <boxGeometry args={[0.06, 0.06, 0.02]} />
    </mesh>
    <mesh position={[0, 2.9, half + 0.03]} material={MAT.dark}>
      <boxGeometry args={[1.15, 0.24, 0.06]} />
    </mesh>
    <mesh position={[0, 2.9, half + 0.07]} material={MAT.light}>
      <boxGeometry args={[1.02, 0.07, 0.02]} />
    </mesh>

    {/* the cab: pale floor, glazed sides, bronze handrail, lit ceiling */}
    <group ref={cab} position={[0, floorIndex * FLOOR_HEIGHT + 0.02, 0]}>
      <mesh position={[0, 0.04, 0]} material={MAT.stone}>
        <boxGeometry args={[cabHalf * 2, 0.08, cabHalf * 2]} />
      </mesh>
      <mesh position={[0, 2.28, 0]} material={MAT.frame}>
        <boxGeometry args={[cabHalf * 2, 0.1, cabHalf * 2]} />
      </mesh>
      <mesh position={[0, 2.21, 0]} material={MAT.light}>
        <boxGeometry args={[cabHalf * 2 - 0.3, 0.03, cabHalf * 2 - 0.3]} />
      </mesh>
      {quality === 'high' && <pointLight position={[0, 2.0, 0]} intensity={4.5} distance={4.5} decay={2} color="#ffeccd" />}
      {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([sideX, sideZ]) => <mesh key={`cab-${sideX}-${sideZ}`} position={[sideX * (cabHalf - 0.05), 1.14, sideZ * (cabHalf - 0.05)]} material={MAT.frame}>
        <boxGeometry args={[0.09, 2.2, 0.09]} />
      </mesh>)}
      {[-1, 1].map((side) => <group key={`cab-glass-${side}`}>
        <mesh position={[side * (cabHalf - 0.01), 1.14, 0]} material={MAT.storeGlass}>
          <boxGeometry args={[0.03, 2.2, cabHalf * 2 - 0.12]} />
        </mesh>
        <mesh position={[0, 1.14, side * (cabHalf - 0.01)]} material={MAT.storeGlass}>
          <boxGeometry args={[cabHalf * 2 - 0.12, 2.2, 0.03]} />
        </mesh>
      </group>)}
      {/* automatic cab doors: glazed leaves with aluminium rails and a gasket */}
      {[{ ref: cabDoorLeft, side: -1 }, { ref: cabDoorRight, side: 1 }].map((leaf) => <group key={leaf.side} ref={leaf.ref} position={[leaf.side * 0.44, 0, cabHalf - 0.02]}>
        <mesh position={[0, 1.14, 0]} material={MAT.storeGlass}>
          <boxGeometry args={[0.84, 2.2, 0.035]} />
        </mesh>
        <mesh position={[0, 2.18, 0]} material={MAT.frame}>
          <boxGeometry args={[0.86, 0.08, 0.06]} />
        </mesh>
        <mesh position={[0, 0.08, 0]} material={MAT.frame}>
          <boxGeometry args={[0.86, 0.16, 0.06]} />
        </mesh>
        {[-1, 1].map((edge) => <mesh key={edge} position={[edge * 0.41, 1.14, 0]} material={MAT.frame}>
          <boxGeometry args={[0.05, 2.2, 0.06]} />
        </mesh>)}
        <mesh position={[0, 1.1, 0.032]} material={MAT.bronze}>
          <boxGeometry args={[0.03, 0.72, 0.03]} />
        </mesh>
      </group>)}
      {/* floor indicator above the doors */}
      {label && <mesh position={[0, 2.06, cabHalf - 0.055]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[0.46, 0.12]} />
        <meshBasicMaterial map={label} toneMapped={false} />
      </mesh>}
      {/* floor buttons inside the cab, wired to the reticle */}
      <mesh position={[cabHalf - 0.3, 1.62, -cabHalf + 0.055]} material={MAT.frame}>
        <boxGeometry args={[0.3, 0.56, 0.04]} />
      </mesh>
      <mesh position={[cabHalf - 0.3, 1.9, -cabHalf + 0.078]} material={MAT.bronze}>
        <boxGeometry args={[0.22, 0.03, 0.008]} />
      </mesh>
      <group position={[cabHalf - 0.3, 1.76, -cabHalf + 0.09]}>
        {floors.map((floor, index) => <LiftButton key={floor.id} floor={floor} index={index} count={floors.length} current={floor.id === floorId} registerLiftTarget={registerLiftTarget} />)}
      </group>
      <mesh position={[0, 1.02, -cabHalf + 0.08]} material={MAT.bronze}>
        <boxGeometry args={[cabHalf * 2 - 0.3, 0.06, 0.06]} />
      </mesh>
      <mesh position={[-cabHalf + 0.08, 1.02, 0]} material={MAT.bronze}>
        <boxGeometry args={[0.06, 0.06, cabHalf * 2 - 0.3]} />
      </mesh>
    </group>
  </group>
}

/* ---------------------------------------------------------------------------
 * Atrium planting and corridor furniture.
 * ------------------------------------------------------------------------- */
function Tree({ position, scale = 1 }) {
  return <group position={position} scale={scale}>
    <mesh position={[0, 1.5, 0]} material={MAT.trunk}>
      <cylinderGeometry args={[0.11, 0.17, 3, 8]} />
    </mesh>
    {[[0, 3.5, 0, 1.15], [0.55, 3.1, 0.35, 0.8], [-0.5, 3.2, -0.3, 0.85], [0.1, 4.15, -0.1, 0.75]].map(([x, y, z, size], index) => <mesh key={index} position={[x, y, z]} material={index % 2 ? MAT.foliageLight : MAT.foliage}>
      <icosahedronGeometry args={[size, 1]} />
    </mesh>)}
  </group>
}

function Planter({ position, radius = 0.85, height = 0.7 }) {
  return <group position={position}>
    <mesh position={[0, height / 2, 0]} material={MAT.stone}>
      <cylinderGeometry args={[radius, radius * 0.92, height, 20]} />
    </mesh>
    <mesh position={[0, height + 0.01, 0]} material={MAT.soil}>
      <cylinderGeometry args={[radius - 0.07, radius - 0.07, 0.04, 20]} />
    </mesh>
    {[[0, 0, 0, 0.5], [0.28, 0.1, 0.1, 0.34], [-0.26, 0.06, -0.14, 0.32]].map(([x, y, z, size], index) => <mesh key={index} position={[x, height + 0.3 + y, z]} material={index % 2 ? MAT.foliageLight : MAT.foliage}>
      <icosahedronGeometry args={[size, 1]} />
    </mesh>)}
  </group>
}

function Bench({ position, rotation = 0 }) {
  return <group position={position} rotation={[0, rotation, 0]}>
    <mesh position={[0, 0.44, 0]} material={MAT.wood}>
      <boxGeometry args={[1.9, 0.09, 0.56]} />
    </mesh>
    {[[-0.78, 0.4], [0.78, 0.4]].map(([x], index) => <mesh key={index} position={[x, 0.21, 0]} material={MAT.metal}>
      <boxGeometry args={[0.08, 0.42, 0.46]} />
    </mesh>)}
    <mesh position={[0, 0.68, -0.24]} material={MAT.wood}>
      <boxGeometry args={[1.9, 0.42, 0.07]} />
    </mesh>
  </group>
}

export function AtriumGarden({ mallLength }) {
  /* Set well back from the doors: the entrance foyer stays clear and the tree
   * reads as the centre of the atrium instead of blocking the front door. */
  const z = 6
  return <group>
    <mesh position={[0, 0.13, z]} material={MAT.stone}>
      <cylinderGeometry args={[2.5, 2.6, 0.26, 40]} />
    </mesh>
    <mesh position={[0, 0.27, z]} material={MAT.soil}>
      <cylinderGeometry args={[2.32, 2.32, 0.06, 40]} />
    </mesh>
    <mesh position={[0, 0.31, z]} material={MAT.foliage}>
      <cylinderGeometry args={[1.9, 1.9, 0.18, 32]} />
    </mesh>
    <Tree position={[0, 0.3, z]} scale={1.05} />
    {[[1.35, 0.6], [-1.3, -0.7], [0.4, -1.5], [-0.6, 1.4]].map(([x, offsetZ], index) => <Planter key={index} position={[x, 0.26, z + offsetZ]} radius={0.55} height={0.42} />)}
    {[[-2.2, z + 9], [2.2, z + 9], [-2.2, z + mallLength * 0.42], [2.2, z + mallLength * 0.42]].map(([x, benchZ], index) => <Bench key={`bench-${index}`} position={[x, 0, benchZ]} rotation={x < 0 ? Math.PI / 2 : -Math.PI / 2} />)}
    {[[-4.9, z + 7.4], [4.9, z + 7.4], [-4.9, z + mallLength * 0.48], [4.9, z + mallLength * 0.48]].map(([x, treeZ], index) => <group key={`tree-${index}`}>
      <Planter position={[x, 0, treeZ]} radius={0.8} height={0.55} />
      <Tree position={[x, 0.5, treeZ]} scale={0.82} />
    </group>)}
  </group>
}

/* ---------------------------------------------------------------------------
 * Directory totems help the corridor read like a real mall.
 * ------------------------------------------------------------------------- */
export function DirectoryTotems({ mallLength, floors }) {
  const positions = [[-4.65, 6.5], [4.65, 6.5], [-4.65, mallLength * 0.6], [4.65, mallLength * 0.6]]
  return <>{positions.map(([x, z], index) => <group key={index} position={[x, 0, z]} rotation={[0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
    <mesh position={[0, 1.15, 0]} material={MAT.stone}>
      <boxGeometry args={[0.86, 2.3, 0.16]} />
    </mesh>
    <mesh position={[0, 1.45, 0.06]} material={MAT.dark}>
      <boxGeometry args={[0.78, 0.96, 0.08]} />
    </mesh>
    <mesh position={[0, 1.45, 0.09]} material={MAT.light}>
      <boxGeometry args={[0.72, 0.9, 0.02]} />
    </mesh>
    <mesh position={[0, 2.32, 0]} material={MAT.light}>
      <boxGeometry args={[0.7, 0.04, 0.14]} />
    </mesh>
    <mesh position={[0, 0.06, 0]} material={MAT.metal}>
      <boxGeometry args={[0.94, 0.12, 0.34]} />
    </mesh>
    {index === 0 && floors.length > 1 && <mesh position={[0, 1.45, 0.1]} material={MAT.dark}>
      <boxGeometry args={[0.5, 0.1, 0.02]} />
    </mesh>}
  </group>)}</>
}
