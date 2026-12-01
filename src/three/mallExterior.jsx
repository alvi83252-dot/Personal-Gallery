import { Component, Suspense, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import {
  BackSide,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  IcosahedronGeometry,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  SphereGeometry,
  Vector3,
} from 'three'
import { VIEWPOINT } from '../data/viewpoint.js'
import SlidingDoors from './SlidingDoors.jsx'
import { getNeonMaterial } from './neon.jsx'

/*
 * CC0 models (no attribution required) from 3dassets.dev, baked into the repo:
 * park trees — /assets/city-park-and-playground-park-tree-broadleaf-0d7e2fa1 and
 * -conifer-f8c4d290; park bench — /assets/city-park-and-playground-park-bench-dfa5e953;
 * round hay bale — /assets/farm-and-working-animals-hd-hay-bale-round-e1b0854b.
 */
const MODELS = {
  broadleaf: '/models/park-tree-broadleaf.glb',
  conifer: '/models/park-tree-conifer.glb',
  bench: '/models/park-bench.glb',
  hayBale: '/models/hay-bale-round.glb',
}

/* ---------------------------------------------------------------------------
 * The site around the mall.
 *
 * The centre stands on the north side of the DJ 764 in Finiș: a paved entrance
 * forecourt, a marked car park to the west, pavements and a crossing on the
 * road, planted beds and street furniture, and the commune's real houses,
 * river and hills beyond.
 * ------------------------------------------------------------------------- */

const MALL_HALF_WIDTH = 22.2
const MALL_FRONT_Z = -10.4
const ROAD_Z = -48
const ROAD_WIDTH = 11
const PAVEMENT_Z = -41.4
const FORECOURT = { width: 52, depth: 29, centerZ: -25 }
const CAR_PARK = { width: 62, depth: 28, centerX: -61, centerZ: -26 }

const bayWidth = 2.7
const bayLength = 5
const bayStartX = CAR_PARK.centerX - CAR_PARK.width / 2 + 1.4
const bayCount = Math.floor((CAR_PARK.width - 3) / bayWidth)

/* ---------------------------------------------------------------------------
 * Surface textures.
 *
 * The previous exterior was flat colour only, which is why it read as a
 * prototype: one untextured plane answers every surface with the same pale
 * value. These are drawn once into canvases, tiled per mesh, and used as both
 * colour and bump maps so asphalt, paving, grass and stone keep their grain
 * under direct sun.
 * ------------------------------------------------------------------------- */
const TILE = 512
const hasDOM = typeof document !== 'undefined'

const seeded = (seed) => {
  let value = seed % 2147483647
  if (value <= 0) value += 2147483646
  return () => {
    value = (value * 16807) % 2147483647
    return value / 2147483647
  }
}

function canvasSurface(painter, seed) {
  if (!hasDOM) return null
  const canvas = document.createElement('canvas')
  canvas.width = TILE
  canvas.height = TILE
  const context = canvas.getContext('2d')
  if (!context) return null
  painter(context, TILE, seeded(seed))
  const texture = new CanvasTexture(canvas)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

function paintGrass(context, size, random) {
  context.fillStyle = '#465c33'
  context.fillRect(0, 0, size, size)
  for (let index = 0; index < 3200; index += 1) {
    const green = 54 + Math.floor(random() * 34)
    context.fillStyle = `rgba(${Math.floor(green * 0.66)},${green},${Math.floor(green * 0.44)},${0.1 + random() * 0.18})`
    context.beginPath()
    context.arc(random() * size, random() * size, 2 + random() * 7, 0, Math.PI * 2)
    context.fill()
  }
  for (let index = 0; index < 5200; index += 1) {
    const green = 74 + Math.floor(random() * 42)
    context.fillStyle = `rgba(${Math.floor(green * 0.72)},${green},${Math.floor(green * 0.46)},${0.14 + random() * 0.22})`
    context.fillRect(random() * size, random() * size, 1, 1 + random() * 2)
  }
}

function paintAsphalt(context, size, random) {
  context.fillStyle = '#2f3337'
  context.fillRect(0, 0, size, size)
  for (let index = 0; index < 11000; index += 1) {
    const tone = 36 + Math.floor(random() * 48)
    context.fillStyle = `rgba(${tone},${tone + 2},${tone + 4},${0.18 + random() * 0.5})`
    context.beginPath()
    context.arc(random() * size, random() * size, 0.5 + random() * 1.5, 0, Math.PI * 2)
    context.fill()
  }
  context.strokeStyle = 'rgba(18,20,22,0.45)'
  context.lineWidth = 2
  for (let index = 0; index < 3; index += 1) {
    const y = random() * size
    context.beginPath()
    context.moveTo(0, y)
    context.bezierCurveTo(size * 0.32, y + 18, size * 0.66, y - 22, size, y + 10)
    context.stroke()
  }
}

function paintPaving(context, size, random) {
  const tones = ['#c6bfb1', '#bdb6a7', '#cbc5b8', '#b6afa1', '#c1b9ab', '#d0c9bb']
  context.fillStyle = '#8b8579'
  context.fillRect(0, 0, size, size)
  const cells = 4
  const cell = size / cells
  const gap = 3
  for (let row = 0; row < cells; row += 1) {
    for (let column = 0; column < cells; column += 1) {
      context.fillStyle = tones[Math.floor(random() * tones.length)]
      context.fillRect(column * cell + gap, row * cell + gap, cell - gap * 2, cell - gap * 2)
      for (let speck = 0; speck < 60; speck += 1) {
        const light = random() > 0.5
        context.fillStyle = light ? `rgba(255,255,255,${random() * 0.05})` : `rgba(60,56,48,${random() * 0.06})`
        context.fillRect(column * cell + gap + random() * (cell - gap * 2), row * cell + gap + random() * (cell - gap * 2), 1 + random() * 2, 1 + random() * 2)
      }
    }
  }
}

function paintStone(context, size, random) {
  const tones = ['#d9d3c6', '#d2ccbe', '#dfd9cc', '#cdc6b7']
  context.fillStyle = '#a9a294'
  context.fillRect(0, 0, size, size)
  const columns = 2
  const rows = 3
  const cellW = size / columns
  const cellH = size / rows
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = column * cellW
      const y = row * cellH
      context.fillStyle = tones[Math.floor(random() * tones.length)]
      context.fillRect(x + 2, y + 2, cellW - 4, cellH - 4)
      for (let streak = 0; streak < 26; streak += 1) {
        context.fillStyle = `rgba(120,112,96,${random() * 0.07})`
        context.fillRect(x + 4 + random() * (cellW - 8), y + 4, 1 + random() * 2, cellH - 8)
      }
      for (let speck = 0; speck < 40; speck += 1) {
        context.fillStyle = `rgba(255,255,255,${random() * 0.06})`
        context.fillRect(x + 4 + random() * (cellW - 8), y + 4 + random() * (cellH - 8), 1, 1)
      }
    }
  }
}

function paintConcrete(context, size, random) {
  context.fillStyle = '#b2ada1'
  context.fillRect(0, 0, size, size)
  for (let index = 0; index < 1400; index += 1) {
    const tone = 150 + Math.floor(random() * 40)
    context.fillStyle = `rgba(${tone},${tone - 3},${tone - 9},${0.08 + random() * 0.18})`
    context.beginPath()
    context.arc(random() * size, random() * size, 2 + random() * 16, 0, Math.PI * 2)
    context.fill()
  }
  context.fillStyle = 'rgba(88,82,72,0.1)'
  for (let line = 1; line < 4; line += 1) context.fillRect(0, (size / 4) * line, size, 2)
}

/* What you see through the curtain wall: a dim retail interior with warm
 * ceiling light and shopfront structure, rather than a black panel. */
function paintInterior(context, size, random) {
  const gradient = context.createLinearGradient(0, 0, 0, size)
  gradient.addColorStop(0, '#131a20')
  gradient.addColorStop(0.45, '#20272e')
  gradient.addColorStop(1, '#2b333a')
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)
  for (let bay = 0; bay < 6; bay += 1) {
    const x = bay * (size / 6)
    context.fillStyle = 'rgba(10,14,18,0.55)'
    context.fillRect(x, 0, 5, size)
    /* ceiling light trough */
    context.fillStyle = 'rgba(255,224,176,0.5)'
    context.fillRect(x + 12, size * 0.16, size / 6 - 24, 7)
    /* lit shopfront below */
    const warm = 0.16 + random() * 0.16
    context.fillStyle = `rgba(255,214,164,${warm})`
    context.fillRect(x + 16, size * 0.42, size / 6 - 32, size * 0.44)
  }
  for (let index = 0; index < 900; index += 1) {
    context.fillStyle = `rgba(255,232,200,${random() * 0.18})`
    context.fillRect(random() * size, size * (0.34 + random() * 0.6), 2 + random() * 5, 2 + random() * 4)
  }
}

function paintRoof(context, size, random) {
  context.fillStyle = '#585c5a'
  context.fillRect(0, 0, size, size)
  for (let index = 0; index < 9000; index += 1) {
    const tone = 62 + Math.floor(random() * 46)
    context.fillStyle = `rgba(${tone},${tone + 2},${tone},${0.25 + random() * 0.5})`
    context.beginPath()
    context.arc(random() * size, random() * size, 0.8 + random() * 2.2, 0, Math.PI * 2)
    context.fill()
  }
}

const textureCache = new Map()
function surface(key, painter, seed) {
  if (textureCache.has(key)) return textureCache.get(key)
  const texture = canvasSurface(painter, seed)
  textureCache.set(key, texture)
  return texture
}

const TEX = {
  grass: surface('grass', paintGrass, 11),
  asphalt: surface('asphalt', paintAsphalt, 23),
  paving: surface('paving', paintPaving, 31),
  stone: surface('stone', paintStone, 43),
  concrete: surface('concrete', paintConcrete, 57),
  roof: surface('roof', paintRoof, 67),
  interior: surface('interior', paintInterior, 73),
}

const tiledCache = new Map()
/* One material per repeat pattern, cloned from a shared surface. */
function tiled(key, material, repeatX, repeatY) {
  const id = `${key}:${repeatX}:${repeatY}`
  const cached = tiledCache.get(id)
  if (cached) return cached
  const clone = material.clone()
  if (material.map) {
    const map = material.map.clone()
    map.wrapS = RepeatWrapping
    map.wrapT = RepeatWrapping
    map.repeat.set(repeatX, repeatY)
    map.needsUpdate = true
    clone.map = map
    if (material.bumpMap) clone.bumpMap = map
    if (material.emissiveMap) clone.emissiveMap = map
  }
  tiledCache.set(id, clone)
  return clone
}

const MAT = {
  grass: new MeshStandardMaterial({ map: TEX.grass, roughness: 1 }),
  grassField: new MeshStandardMaterial({ map: TEX.grass, color: '#d9c894', roughness: 1 }),
  asphalt: new MeshStandardMaterial({ map: TEX.asphalt, roughness: 0.95, metalness: 0.02, bumpMap: TEX.asphalt, bumpScale: 0.03 }),
  paving: new MeshStandardMaterial({ map: TEX.paving, color: '#bdb6a8', roughness: 0.86, bumpMap: TEX.paving, bumpScale: 0.025 }),
  stone: new MeshStandardMaterial({ map: TEX.stone, color: '#efe9db', roughness: 0.74, bumpMap: TEX.stone, bumpScale: 0.02 }),
  concrete: new MeshStandardMaterial({ map: TEX.concrete, roughness: 0.9, bumpMap: TEX.concrete, bumpScale: 0.02 }),
  roof: new MeshStandardMaterial({ map: TEX.roof, roughness: 0.95, bumpMap: TEX.roof, bumpScale: 0.03 }),
  kerb: new MeshStandardMaterial({ color: '#c8c2b4', roughness: 0.86 }),
  roadPaint: new MeshStandardMaterial({ color: '#e8e5dc', roughness: 0.72 }),
  wood: new MeshStandardMaterial({ color: '#8d6b45', roughness: 0.82 }),
  soil: new MeshStandardMaterial({ color: '#463a2c', roughness: 0.98 }),
  tactile: new MeshStandardMaterial({ color: '#c9a24a', roughness: 0.86 }),
  tactileStud: new MeshStandardMaterial({ color: '#d8b25c', roughness: 0.8 }),
  foliage: new MeshStandardMaterial({ color: '#4d6b3d', roughness: 0.94 }),
  frame: new MeshStandardMaterial({ color: '#dde1e3', roughness: 0.32, metalness: 0.6, envMapIntensity: 1.4 }),
  dark: new MeshStandardMaterial({ color: '#22292e', roughness: 0.5, metalness: 0.3 }),
  metal: new MeshStandardMaterial({ color: '#8f959a', roughness: 0.32, metalness: 0.8, envMapIntensity: 1.1 }),
  lamp: new MeshStandardMaterial({ color: '#f7efdd', emissive: new Color('#ffd9a1'), emissiveIntensity: 1.5 }),
  lightStrip: new MeshStandardMaterial({ color: '#fff6e6', emissive: new Color('#ffe9c4'), emissiveIntensity: 1.2 }),
  interior: new MeshStandardMaterial({
    map: TEX.interior,
    emissiveMap: TEX.interior,
    emissive: new Color('#ffe0b2'),
    emissiveIntensity: 0.5,
    roughness: 0.7,
    metalness: 0.05,
  }),
  water: new MeshPhysicalMaterial({ color: '#5f7f83', roughness: 0.12, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.06 }),
  curtainGlass: new MeshPhysicalMaterial({
    color: '#a8c8d4', metalness: 0.42, roughness: 0.05, transparent: true, opacity: 0.42,
    ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 2, side: DoubleSide, depthWrite: false,
  }),
  doorGlass: new MeshPhysicalMaterial({
    color: '#d7e6e8', metalness: 0.05, roughness: 0.03, transparent: true, opacity: 0.26,
    ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5, side: DoubleSide, depthWrite: false,
  }),
  /* White base so per-instance colours land exact. */
  tint: new MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }),
}

const UNIT_BOX = new BoxGeometry(1, 1, 1)
const UNIT_SPHERE = new SphereGeometry(0.5, 10, 8)
const UNIT_CROWN = new IcosahedronGeometry(1, 1)
const UNIT_TRUNK = new CylinderGeometry(0.18, 0.3, 1, 7)
const UNIT_LEAF = new PlaneGeometry(0.26, 0.16)

/* Sprite masks keep drifting leaves and snowflakes from reading as square dots. */
function particleSprite(key, painter) {
  if (!hasDOM) return null
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const context = canvas.getContext('2d')
  if (!context) return null
  painter(context)
  const texture = new CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}
const LEAF_SPRITE = particleSprite('leaf', (context) => {
  context.fillStyle = '#ffffff'
  context.beginPath()
  context.ellipse(32, 32, 22, 11, Math.PI / 5, 0, Math.PI * 2)
  context.fill()
  context.strokeStyle = 'rgba(0,0,0,0.35)'
  context.lineWidth = 1.5
  context.beginPath()
  context.moveTo(14, 45)
  context.lineTo(50, 19)
  context.stroke()
})
const FLAKE_SPRITE = particleSprite('flake', (context) => {
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 30)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.55, 'rgba(255,255,255,0.7)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
})
const HILL_MATERIAL = new MeshStandardMaterial({ color: '#5b7046', roughness: 1, side: DoubleSide })
const RIDGE_MATERIAL = new MeshStandardMaterial({ color: '#7f91a2', roughness: 1, side: DoubleSide })

/* ---------------------------------------------------------------------------
 * Signage artwork.
 * ------------------------------------------------------------------------- */
const signCache = new Map()
function signTexture(key, width, height, paint) {
  const cached = signCache.get(key)
  if (cached) return cached
  if (!hasDOM) return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null
  paint(context, width, height)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.needsUpdate = true
  signCache.set(key, texture)
  return texture
}

const facadeSign = (name, viewpoint = VIEWPOINT) => signTexture(`sign:${name}:${viewpoint.id}`, 1024, 256, (context, width, height) => {
  const gradient = context.createLinearGradient(0, 0, 0, height)
  gradient.addColorStop(0, '#232a2f')
  gradient.addColorStop(1, '#161c21')
  context.fillStyle = gradient
  context.fillRect(0, 0, width, height)
  context.fillStyle = 'rgba(198,166,110,0.85)'
  context.fillRect(0, height - 6, width, 3)
  context.fillStyle = '#f3ecdb'
  context.font = '600 92px "Manrope", system-ui, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(name || 'Mall', width / 2, height * 0.44)
  context.fillStyle = '#bfa878'
  context.font = '500 38px "Manrope", system-ui, sans-serif'
  context.fillText(`${viewpoint.name.toUpperCase()} · ${viewpoint.county.toUpperCase()}`, width / 2, height * 0.75)
})

const adBoard = (variant) => signTexture(`ad:${variant}`, 512, 320, (context, width, height) => {
  const palettes = [
    ['#c0563f', '#7d2f22', 'AUTUMN EDIT', 'NOW IN STORE'],
    ['#3f6f74', '#22454a', 'LATE NIGHTS', 'OPEN UNTIL 22:00'],
  ]
  const [top, bottom, title, subtitle] = palettes[variant % palettes.length]
  const gradient = context.createLinearGradient(0, 0, width, height)
  gradient.addColorStop(0, top)
  gradient.addColorStop(1, bottom)
  context.fillStyle = gradient
  context.fillRect(0, 0, width, height)
  context.fillStyle = 'rgba(255,255,255,0.12)'
  for (let index = 0; index < 6; index += 1) {
    context.beginPath()
    context.arc(60 + index * 90, 60 + (index % 3) * 40, 46, 0, Math.PI * 2)
    context.fill()
  }
  context.fillStyle = '#fdf6e9'
  context.font = '600 54px "Manrope", system-ui, sans-serif'
  context.textAlign = 'left'
  context.fillText(title, 34, height * 0.56)
  context.font = '500 26px "Manrope", system-ui, sans-serif'
  context.fillStyle = 'rgba(253,246,233,0.82)'
  context.fillText(subtitle, 34, height * 0.72)
  context.strokeStyle = 'rgba(253,246,233,0.5)'
  context.lineWidth = 2
  context.beginPath()
  context.moveTo(34, height * 0.4)
  context.lineTo(150, height * 0.4)
  context.stroke()
})

/* ---------------------------------------------------------------------------
 * GLB props. Each one loads behind its own boundary: a blocked download or a
 * corrupt file must cost us one model, never the whole scene.
 * ------------------------------------------------------------------------- */
class PropBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error) {
    console.warn('A village prop could not be loaded; the rest of the scene keeps rendering.', error)
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

function Prop({ children }) {
  return <Suspense fallback={null}><PropBoundary>{children}</PropBoundary></Suspense>
}

/* Models arrive around their own origin; drop each one until its lowest point
 * meets the ground instead of guessing where the trunk or legs end. */
const groundOffset = (model) => {
  const box = new Box3().setFromObject(model)
  return Number.isFinite(box.min.y) ? -box.min.y : 0
}

function Tree({ position, scale = 1, variety = 0 }) {
  const { scene } = useGLTF(variety === 0 ? MODELS.broadleaf : MODELS.conifer)
  const model = useMemo(() => scene.clone(true), [scene])
  const lift = useMemo(() => groundOffset(model), [model])
  return <group position={position} scale={scale}>
    <primitive object={model} position={[0, lift, 0]} castShadow receiveShadow />
  </group>
}

function Haystack({ position, rotation = 0 }) {
  const { scene } = useGLTF(MODELS.hayBale)
  const model = useMemo(() => scene.clone(true), [scene])
  const lift = useMemo(() => groundOffset(model), [model])
  return <group position={position} rotation={[0, rotation, 0]}>
    <primitive object={model} position={[0, lift, 0]} castShadow receiveShadow />
  </group>
}

function Bench({ position, rotation = 0 }) {
  const { scene } = useGLTF(MODELS.bench)
  const model = useMemo(() => scene.clone(true), [scene])
  const lift = useMemo(() => groundOffset(model), [model])
  return <group position={position} rotation={[0, rotation, 0]}>
    <primitive object={model} position={[0, lift, 0]} castShadow receiveShadow />
  </group>
}

useGLTF.preload(MODELS.broadleaf)
useGLTF.preload(MODELS.conifer)
useGLTF.preload(MODELS.bench)
useGLTF.preload(MODELS.hayBale)

/* ---------------------------------------------------------------------------
 * Site furniture.
 * ------------------------------------------------------------------------- */

/* One instanced mesh handles every painted line, hedge block and flower head,
 * so the car park and beds cost a handful of draw calls rather than hundreds. */
function Instances({ items, geometry, material, castShadow = false, receiveShadow = false }) {
  const reference = useRef()
  useLayoutEffect(() => {
    const mesh = reference.current
    if (!mesh) return
    const dummy = new Object3D()
    const color = new Color()
    items.forEach((item, index) => {
      dummy.position.set(item.x, item.y, item.z)
      dummy.rotation.set(item.rx || 0, item.ry || 0, item.rz || 0)
      dummy.scale.set(item.sx ?? item.size ?? 1, item.sy ?? item.size ?? 1, item.sz ?? item.size ?? 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
      if (item.color) mesh.setColorAt(index, color.set(item.color))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [items])
  return <instancedMesh
    ref={reference}
    args={[geometry, material, items.length]}
    castShadow={castShadow}
    receiveShadow={receiveShadow}
  />
}

function ParkingBays() {
  const lines = useMemo(() => {
    const list = []
    const rows = [
      { z: -17.5, angle: 0 },
      { z: -29.5, angle: Math.PI },
    ]
    rows.forEach((row) => {
      for (let index = 0; index <= bayCount; index += 1) {
        list.push({ x: bayStartX + index * bayWidth - bayWidth / 2, y: 0.045, z: row.z, sx: 0.1, sy: 0.01, sz: bayLength })
        list.push({ x: bayStartX + index * bayWidth - bayWidth / 2, y: 0.045, z: row.z + (row.angle ? -1 : 1) * (bayLength / 2 - 0.15), sx: bayWidth - 0.2, sy: 0.01, sz: 0.1 })
      }
    })
    return list
  }, [])
  return <Instances items={lines} geometry={UNIT_BOX} material={MAT.roadPaint} />
}

function Car({ position, rotation = 0, color = '#7a8288', night = false }) {
  const paint = useMemo(() => new MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.55, envMapIntensity: 1.2 }), [color])
  return <group position={position} rotation={[0, rotation, 0]}>
    <mesh position={[0, 0.66, 0]} material={paint} castShadow receiveShadow>
      <boxGeometry args={[1.82, 0.62, 4.2]} />
    </mesh>
    <mesh position={[0, 1.06, -0.15]} castShadow>
      <boxGeometry args={[1.66, 0.56, 2.2]} />
      <meshPhysicalMaterial color="#2b3238" roughness={0.08} metalness={0.2} clearcoat={1} clearcoatRoughness={0.05} />
    </mesh>
    <mesh position={[0, 0.32, 0]} material={MAT.dark}>
      <boxGeometry args={[1.86, 0.22, 4.0]} />
    </mesh>
    {[-1, 1].map((side) => [-1.36, 1.4].map((z) => <mesh key={`${side}-${z}`} position={[side * 0.86, 0.34, z]} rotation={[0, 0, Math.PI / 2]} material={MAT.dark} castShadow>
      <cylinderGeometry args={[0.33, 0.33, 0.24, 12]} />
    </mesh>))}
    {[-1, 1].map((side) => <mesh key={`lamp-${side}`} position={[side * 0.56, 0.7, -2.11]} material={night ? MAT.lightStrip : MAT.roadPaint}>
      <boxGeometry args={[0.42, 0.16, 0.06]} />
    </mesh>)}
  </group>
}

function LampPost({ position, intensity, height = 6.2, double = false }) {
  return <group position={position}>
    <mesh position={[0, 0.15, 0]} material={MAT.kerb} castShadow>
      <cylinderGeometry args={[0.3, 0.34, 0.3, 12]} />
    </mesh>
    <mesh position={[0, height / 2 + 0.3, 0]} material={MAT.frame} castShadow>
      <cylinderGeometry args={[0.09, 0.14, height, 10]} />
    </mesh>
    {[-1, 1].filter((side) => double || side === 1).map((side) => <group key={side} position={[0, height + 0.28, 0]}>
      <mesh position={[side * 0.62, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={MAT.frame}>
        <cylinderGeometry args={[0.07, 0.07, 1.24, 8]} />
      </mesh>
      <mesh position={[side * 1.18, -0.06, 0]} material={MAT.frame}>
        <boxGeometry args={[0.76, 0.14, 0.32]} />
      </mesh>
      <mesh position={[side * 1.18, -0.16, 0]} material={MAT.lamp}>
        <boxGeometry args={[0.62, 0.06, 0.24]} />
      </mesh>
      {intensity > 0 && <pointLight position={[side * 1.18, -0.3, 0]} intensity={intensity * 11} distance={20} decay={2} color="#ffd9a1" />}
    </group>)}
  </group>
}

function AdPanel({ position, rotation = 0, texture, night }) {
  if (!texture) return null
  return <group position={position} rotation={[0, rotation, 0]}>
    <mesh material={MAT.dark} castShadow>
      <boxGeometry args={[3.44, 2.24, 0.16]} />
    </mesh>
    <mesh position={[0, 0, 0.09]}>
      <planeGeometry args={[3.24, 2.04]} />
      <meshStandardMaterial
        map={texture}
        emissiveMap={texture}
        emissive="#ffffff"
        emissiveIntensity={night ? 0.95 : 0.3}
        roughness={0.42}
        metalness={0.05}
        toneMapped={false}
      />
    </mesh>
  </group>
}

function PylonSign({ mallName, night, viewpoint = VIEWPOINT }) {
  const board = adBoard(1)
  const sign = facadeSign(mallName, viewpoint)
  return <group position={[20.4, 0, -38.4]}>
    <mesh position={[0, 0.2, 0]} material={MAT.concrete} castShadow receiveShadow>
      <boxGeometry args={[1.9, 0.4, 1.9]} />
    </mesh>
    <mesh position={[0, 3.1, 0]} material={MAT.frame} castShadow>
      <boxGeometry args={[1.5, 6.2, 0.42]} />
    </mesh>
    <mesh position={[0, 5.05, -0.24]} material={MAT.dark}>
      <boxGeometry args={[1.94, 2.3, 0.1]} />
    </mesh>
    {sign && <mesh position={[0, 5.05, -0.3]} rotation={[0, Math.PI, 0]}>
      <planeGeometry args={[1.78, 2.14]} />
      <meshStandardMaterial
        map={sign}
        emissiveMap={sign}
        emissive="#ffe9c4"
        emissiveIntensity={night ? 0.8 : 0.25}
        roughness={0.6}
        toneMapped={false}
      />
    </mesh>}
    <AdPanel position={[0, 2.35, -0.23]} rotation={Math.PI} texture={board} night={night} />
  </group>
}

function FlowerBed({ position, width = 3.4, depth = 3.4, seed = 1 }) {
  const flowers = useMemo(() => {
    const random = seeded(seed)
    const palette = ['#b9556b', '#cfa94a', '#e2dccb', '#a86480', '#bf7550']
    return Array.from({ length: 46 }, () => ({
      x: (random() - 0.5) * (width - 0.9),
      y: 0.52 + random() * 0.12,
      z: (random() - 0.5) * (depth - 0.9),
      size: 0.09 + random() * 0.1,
      color: palette[Math.floor(random() * palette.length)],
    }))
  }, [width, depth, seed])
  const shrubs = useMemo(() => {
    const random = seeded(seed + 7)
    return Array.from({ length: 7 }, () => ({
      x: (random() - 0.5) * (width - 1.1),
      y: 0.6,
      z: (random() - 0.5) * (depth - 1.1),
      size: 0.34 + random() * 0.26,
      color: random() > 0.45 ? '#4a6637' : '#577442',
    }))
  }, [width, depth, seed])
  return <group position={position}>
    <mesh position={[0, 0.26, 0]} material={tiled('bed-wall', MAT.stone, 2.2, 0.4)} castShadow receiveShadow>
      <boxGeometry args={[width, 0.52, depth]} />
    </mesh>
    <mesh position={[0, 0.53, 0]} material={MAT.soil} receiveShadow>
      <boxGeometry args={[width - 0.34, 0.06, depth - 0.34]} />
    </mesh>
    <Instances items={shrubs} geometry={UNIT_SPHERE} material={MAT.tint} castShadow />
    <Instances items={flowers} geometry={UNIT_SPHERE} material={MAT.tint} />
  </group>
}

/* Automatic sliding doors: glazed leaves with aluminium frames, gaskets,
 * kick plates, handles, a head track, a sensor and a status LED. They part as
 * you walk up and close again once you leave. */
function EntranceDoors({ night }) {
  const neon = night ? 1 : 0
  return <group position={[0, 0, MALL_FRONT_Z - 0.35]}>
    <SlidingDoors
      width={4.2}
      height={3.66}
      openDistance={9}
      glassMaterial={MAT.doorGlass}
      frameMaterial={MAT.frame}
      metalMaterial={MAT.metal}
      darkMaterial={MAT.dark}
      accent="#22e7ff"
      neon={neon}
      jambs
      threshold
    />
    {/* ribbed entrance mat, lit apron and a warm interior spill */}
    <mesh position={[0, 0.014, 1.2]} rotation={[-Math.PI / 2, 0, 0]} material={MAT.dark}>
      <planeGeometry args={[4.6, 1.9]} />
    </mesh>
    {Array.from({ length: 9 }, (_, index) => <mesh key={`mat-rib-${index}`} position={[-1.8 + index * 0.45, 0.02, 1.2]} rotation={[-Math.PI / 2, 0, 0]} material={MAT.metal}>
      <planeGeometry args={[0.1, 1.7]} />
    </mesh>)}
    <mesh position={[0, 0.03, -0.34]} material={MAT.metal}>
      <boxGeometry args={[4.5, 0.02, 0.22]} />
    </mesh>
    {neon > 0 && <pointLight position={[0, 3.4, 2.6]} intensity={16} distance={13} decay={2} color="#b8ecff" />}
  </group>
}

/* ---------------------------------------------------------------------------
 * Mall envelope: stone piers, a full-height glass curtain wall, the entrance
 * portal with its canopy and illuminated signage, and a proper roof.
 * ------------------------------------------------------------------------- */
function MallEnvelope({ mallLength, floors, name, night, snow = false, viewpoint = VIEWPOINT }) {
  const centerZ = mallLength / 2 - 10
  const height = Math.max(1, floors.length) * 5.2
  const backZ = mallLength - 10
  const front = MALL_FRONT_Z
  const sign = facadeSign(name, viewpoint)
  const ads = [adBoard(0), adBoard(1)]

  const mullions = useMemo(() => {
    const list = []
    for (let x = 6.2; x <= 21.4; x += 2.15) {
      list.push({ x, y: 5.2, z: front + 0.1, sx: 0.2, sy: 8.6, sz: 0.3 })
      list.push({ x: -x, y: 5.2, z: front + 0.1, sx: 0.2, sy: 8.6, sz: 0.3 })
    }
    return list
  }, [front])

  const fins = useMemo(() => {
    const list = []
    for (let x = 8.6; x <= 20; x += 8.6) {
      list.push({ x, y: height / 2, z: front - 0.3, sx: 0.32, sy: height - 0.5, sz: 0.72 })
      list.push({ x: -x, y: height / 2, z: front - 0.3, sx: 0.32, sy: height - 0.5, sz: 0.72 })
    }
    return list
  }, [height, front])

  return <group>
    {/* main mass: stone-clad walls */}
    {[-1, 1].map((side) => <mesh key={`side-${side}`} position={[side * MALL_HALF_WIDTH, height / 2, centerZ]} material={tiled('stone-side', MAT.stone, mallLength / 2.6, height / 1.3)} castShadow receiveShadow>
      <boxGeometry args={[0.6, height, mallLength]} />
    </mesh>)}
    <mesh position={[0, height / 2, backZ]} material={tiled('stone-back', MAT.stone, (MALL_HALF_WIDTH * 2) / 2.6, height / 1.3)} castShadow receiveShadow>
      <boxGeometry args={[MALL_HALF_WIDTH * 2, height, 0.6]} />
    </mesh>

    {/* side-wall pilasters and eaves band */}
    {[-1, 1].map((side) => <group key={`side-detail-${side}`}>
      {Array.from({ length: Math.max(2, Math.round(mallLength / 8)) }, (_, index) => <mesh key={index} position={[side * (MALL_HALF_WIDTH + 0.22), height / 2, -6 + index * 8]} material={tiled('stone-fin', MAT.stone, 0.7, height / 1.3)} castShadow>
        <boxGeometry args={[0.3, height - 0.4, 0.62]} />
      </mesh>)}
      <mesh position={[side * (MALL_HALF_WIDTH + 0.3), height - 0.42, centerZ]} material={MAT.frame}>
        <boxGeometry args={[0.42, 0.28, mallLength]} />
      </mesh>
    </group>)}
    <mesh position={[0, height - 0.42, backZ - 0.3]} material={MAT.frame}>
      <boxGeometry args={[MALL_HALF_WIDTH * 2, 0.28, 0.42]} />
    </mesh>

    {/* front elevation: glass wings over a stone plinth */}
    {[-1, 1].map((side) => <group key={`wing-${side}`}>
      <mesh position={[side * 14.05, 0.45, front - 0.1]} material={tiled('plinth', MAT.stone, 8, 0.6)} castShadow receiveShadow>
        <boxGeometry args={[15.7, 0.9, 1.0]} />
      </mesh>
      <mesh position={[side * 14.05, 5.2, front + 0.02]} material={tiled('interior-wing', MAT.interior, 2, 1)}>
        <boxGeometry args={[15.7, 8.6, 0.12]} />
      </mesh>
      <mesh position={[side * 14.05, 5.2, front + 0.06]} material={MAT.curtainGlass}>
        <boxGeometry args={[15.7, 8.6, 0.05]} />
      </mesh>
      {[0.92, 9.4].map((y) => <mesh key={`transom-${y}`} position={[side * 14.05, y, front + 0.1]} material={MAT.frame} castShadow>
        <boxGeometry args={[15.7, 0.17, 0.26]} />
      </mesh>)}
      {/* stone spandrel splitting the glazing into two storeys */}
      <mesh position={[side * 14.05, 5.2, front - 0.14]} material={tiled('spandrel', MAT.stone, 8, 0.35)} castShadow receiveShadow>
        <boxGeometry args={[15.7, 0.74, 0.56]} />
      </mesh>
      <mesh position={[side * 14.05, 5.2, front - 0.44]} material={MAT.frame}>
        <boxGeometry args={[15.7, 0.1, 0.06]} />
      </mesh>
      <mesh position={[side * 14.05, height - 0.26, front + 0.1]} material={MAT.frame}>
        <boxGeometry args={[15.7, 0.3, 0.3]} />
      </mesh>
      {/* magenta neon line where the glazing meets the parapet */}
      <mesh position={[side * 14.05, height - 0.5, front + 0.16]} material={getNeonMaterial('#ff2f92', night ? 1 : 0)}>
        <boxGeometry args={[15.4, 0.03, 0.03]} />
      </mesh>
    </group>)}

    <Instances items={mullions} geometry={UNIT_BOX} material={MAT.frame} castShadow />
    <Instances items={fins} geometry={UNIT_BOX} material={tiled('stone-fin-front', MAT.stone, 0.6, height / 1.3)} castShadow />

    {/* corner piers + entrance piers */}
    {[-1, 1].map((side) => <group key={`pier-${side}`}>
      <mesh position={[side * (MALL_HALF_WIDTH - 0.2), height / 2, front - 0.2]} material={tiled('stone-pier', MAT.stone, 0.5, height / 1.3)} castShadow>
        <boxGeometry args={[1.6, height, 1.5]} />
      </mesh>
      <mesh position={[side * 5.6, (height - 0.4) / 2, front - 0.16]} material={tiled('stone-entry-pier', MAT.stone, 0.5, height / 1.3)} castShadow>
        <boxGeometry args={[1.2, height - 0.4, 1.1]} />
      </mesh>
    </group>)}

    {/* entrance bay: recessed glazing, portal, luminous sign band */}
    <group position={[0, 0, front]}>
      {[-1, 1].map((side) => <mesh key={`entry-glass-${side}`} position={[side * 3.9, 2.25, 0.02]} material={MAT.curtainGlass}>
        <boxGeometry args={[2.3, 4.3, 0.06]} />
      </mesh>)}
      <mesh position={[0, 4.72, 0]} material={tiled('entry-lintel', MAT.stone, 4.6, 0.5)} castShadow>
        <boxGeometry args={[10.4, 0.55, 0.9]} />
      </mesh>
      <mesh position={[0, 6.35, -0.36]} material={MAT.dark} castShadow>
        <boxGeometry args={[13, 2.24, 0.34]} />
      </mesh>
      {sign && <mesh position={[0, 6.35, -0.54]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[12.6, 2.05]} />
        <meshStandardMaterial
          map={sign}
          emissiveMap={sign}
          emissive="#ffe9c4"
          emissiveIntensity={night ? 1.0 : 0.35}
          roughness={0.55}
          toneMapped={false}
        />
      </mesh>}
      <mesh position={[0, 7.6, -0.36]} material={MAT.frame}>
        <boxGeometry args={[13.2, 0.16, 0.4]} />
      </mesh>
      {/* glazing above the sign, up to the parapet */}
      <mesh position={[0, (7.75 + height) / 2, 0.02]} material={tiled('interior-high', MAT.interior, 2, 0.4)}>
        <boxGeometry args={[10.2, height - 7.75, 0.12]} />
      </mesh>
      <mesh position={[0, (7.75 + height) / 2, 0.06]} material={MAT.curtainGlass}>
        <boxGeometry args={[10.2, height - 7.75, 0.05]} />
      </mesh>
    </group>

    <EntranceDoors night={night} />

    {/* canopy over the doors, with a lit soffit */}
    <group position={[0, 4.95, front - 2.2]}>
      <mesh material={MAT.frame} castShadow receiveShadow>
        <boxGeometry args={[15.4, 0.34, 4.7]} />
      </mesh>
      <mesh position={[0, -0.19, 0]} material={MAT.lightStrip}>
        <boxGeometry args={[14.6, 0.04, 4.1]} />
      </mesh>
      {/* neon lip on the canopy after dark */}
      <mesh position={[0, -0.02, 2.33]} material={getNeonMaterial('#22e7ff', night ? 1 : 0)}>
        <boxGeometry args={[15.1, 0.035, 0.035]} />
      </mesh>
      {[-1, 1].map((side) => <mesh key={side} position={[side * 6.6, -2.35, -0.2]} material={MAT.metal} castShadow>
        <cylinderGeometry args={[0.12, 0.12, 4.4, 10]} />
      </mesh>)}
      {snow && <mesh position={[0, 0.2, 0]} material={MAT.tint}>
        <boxGeometry args={[15.2, 0.06, 4.6]} />
      </mesh>}
    </group>

    {/* advertising light boxes flanking the entrance */}
    <AdPanel position={[-11.4, 3.0, front - 0.62]} rotation={Math.PI} texture={ads[0]} night={night} />
    <AdPanel position={[11.4, 3.0, front - 0.62]} rotation={Math.PI} texture={ads[1]} night={night} />

    {/* roof: gravel deck either side of the glazed ridge, parapet, plant */}
    {[-1, 1].map((side) => <mesh key={`roof-${side}`} position={[side * ((MALL_HALF_WIDTH + 3.6) / 2), height, centerZ]} rotation={[-Math.PI / 2, 0, 0]} material={tiled('roof-deck', MAT.roof, 6, 22)} receiveShadow>
      <planeGeometry args={[MALL_HALF_WIDTH - 3.6, mallLength]} />
    </mesh>)}
    {[-1, 1].map((side) => <mesh key={`roof-strip-${side}`} position={[0, height, centerZ + side * (mallLength / 2 + 0.6)]} rotation={[-Math.PI / 2, 0, 0]} material={tiled('roof-strip', MAT.roof, 3, 1)}>
      <planeGeometry args={[7.2, 1.2]} />
    </mesh>)}
    {[
      { position: [0, height + 0.4, front + 0.3], size: [MALL_HALF_WIDTH * 2 + 1.2, 0.8, 0.5] },
      { position: [0, height + 0.4, backZ - 0.3], size: [MALL_HALF_WIDTH * 2 + 1.2, 0.8, 0.5] },
      { position: [MALL_HALF_WIDTH + 0.3, height + 0.4, centerZ], size: [0.5, 0.8, mallLength + 1.2] },
      { position: [-MALL_HALF_WIDTH - 0.3, height + 0.4, centerZ], size: [0.5, 0.8, mallLength + 1.2] },
    ].map((piece, index) => <mesh key={`parapet-${index}`} position={piece.position} material={tiled('parapet', MAT.stone, 8, 0.6)} castShadow>
      <boxGeometry args={piece.size} />
    </mesh>)}

    {/* glazed roof lantern */}
    <group position={[0, height, centerZ]}>
      <mesh position={[0, 0.75, 0]} material={MAT.frame} castShadow>
        <boxGeometry args={[7.7, 0.2, mallLength - 1.2]} />
      </mesh>
      <mesh position={[0, 1.55, 0]} rotation={[0, 0, 0]} material={MAT.curtainGlass}>
        <boxGeometry args={[7.4, 1.4, mallLength - 1.6]} />
      </mesh>
      {Array.from({ length: Math.max(3, Math.round(mallLength / 5)) }, (_, index) => <mesh key={`lantern-${index}`} position={[0, 1.55, centerZ - mallLength / 2 + 2 + index * 5]} material={MAT.frame}>
        <boxGeometry args={[7.6, 1.46, 0.14]} />
      </mesh>)}
      {[-3.7, 0, 3.7].map((x) => <mesh key={`lantern-beam-${x}`} position={[x, 2.28, 0]} material={MAT.frame}>
        <boxGeometry args={[0.14, 0.14, mallLength - 1.6]} />
      </mesh>)}
    </group>

    {/* rooftop plant */}
    {[
      [-11, 1.3, centerZ - mallLength * 0.18, 4.4, 2.2, 3.4],
      [10.5, 1.1, centerZ + mallLength * 0.2, 3.8, 1.8, 3],
      [-12.5, 0.9, centerZ + mallLength * 0.3, 3.2, 1.4, 2.6],
    ].map(([x, h, z, w, dh, d], index) => <group key={`plant-${index}`} position={[x, height, z]}>
      <mesh position={[0, dh / 2 + 0.1, 0]} material={MAT.concrete} castShadow>
        <boxGeometry args={[w, dh, d]} />
      </mesh>
      <mesh position={[0, dh + 0.12, 0]} material={MAT.frame}>
        <boxGeometry args={[w + 0.1, 0.08, d + 0.1]} />
      </mesh>
      <mesh position={[w / 2 - 0.5, dh / 2 + 0.1, 0]} material={MAT.frame}>
        <cylinderGeometry args={[0.28, 0.28, dh * 0.7, 10]} />
      </mesh>
    </group>)}
  </group>
}

/* ---------------------------------------------------------------------------
 * The site: roads, pavements, car park, forecourt and planting.
 * ------------------------------------------------------------------------- */
function Road() {
  const dashes = useMemo(() => Array.from({ length: 34 }, (_, index) => ({
    x: -198 + index * 12,
    y: 0.056,
    z: ROAD_Z,
    sx: 4.4,
    sy: 0.01,
    sz: 0.16,
  })), [])
  const crossings = useMemo(() => Array.from({ length: 7 }, (_, index) => ({
    x: -3.6 + index * 1.2,
    y: 0.06,
    z: ROAD_Z,
    sx: 0.62,
    sy: 0.01,
    sz: 9.4,
  })), [])
  return <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, ROAD_Z]} receiveShadow material={tiled('road', MAT.asphalt, 60, 1.6)}>
      <planeGeometry args={[420, ROAD_WIDTH]} />
    </mesh>
    <Instances items={dashes} geometry={UNIT_BOX} material={MAT.roadPaint} />
    <Instances items={crossings} geometry={UNIT_BOX} material={MAT.roadPaint} />
    {[-ROAD_WIDTH / 2 + 0.18, ROAD_WIDTH / 2 - 0.18].map((offset) => <mesh key={offset} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.052, ROAD_Z + offset]} material={MAT.roadPaint}>
      <planeGeometry args={[420, 0.14]} />
    </mesh>)}
    {/* kerbs and pavements either side */}
    {[1, -1].map((side) => <group key={side}>
      <mesh position={[0, 0.08, ROAD_Z + side * (ROAD_WIDTH / 2 + 0.16)]} material={MAT.kerb} receiveShadow castShadow>
        <boxGeometry args={[420, 0.18, 0.32]} />
      </mesh>
      <mesh position={[0, 0.07, ROAD_Z + side * (ROAD_WIDTH / 2 + 1.6)]} receiveShadow material={tiled(`pavement-${side}`, MAT.paving, 110, 1.1)}>
        <boxGeometry args={[420, 0.15, 2.7]} />
      </mesh>
    </group>)}
  </group>
}

function CarPark({ night, quality }) {
  const bays = useMemo(() => {
    const random = seeded(83)
    return Array.from({ length: 12 }, (_, index) => {
      const row = index % 2
      const column = Math.floor(index / 2)
      return {
        position: [bayStartX + column * bayWidth * 1.02 + (row ? bayWidth / 2 : 0), 0, -17.5 + (row ? -12 : 0)],
        rotation: row ? Math.PI : 0,
        color: ['#8d949a', '#5c666d', '#9a7f68', '#44505a', '#a8a29a'][Math.floor(random() * 5)],
      }
    })
  }, [])
  const islands = useMemo(() => {
    const list = []
    for (let x = CAR_PARK.centerX - 24; x <= CAR_PARK.centerX + 22; x += 11) list.push({ x, z: -36.4 })
    return list
  }, [])
  return <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[CAR_PARK.centerX, 0.035, CAR_PARK.centerZ]} receiveShadow material={tiled('carpark', MAT.asphalt, 14, 6)}>
      <planeGeometry args={[CAR_PARK.width, CAR_PARK.depth]} />
    </mesh>
    <ParkingBays />
    {/* entrance lane from the road */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[CAR_PARK.centerX - 12, 0.038, -40.2]} receiveShadow material={tiled('carpark-lane', MAT.asphalt, 3, 1)}>
      <planeGeometry args={[9, 8]} />
    </mesh>
    {bays.map((bay, index) => <Car key={index} position={bay.position} rotation={bay.rotation} color={bay.color} night={night} />)}
    {islands.map((island, index) => <group key={index} position={[island.x, 0, island.z]}>
      <mesh position={[0, 0.16, 0]} material={MAT.kerb} receiveShadow>
        <boxGeometry args={[4.6, 0.32, 2.4]} />
      </mesh>
      <mesh position={[0, 0.33, 0]} material={MAT.foliage} receiveShadow>
        <boxGeometry args={[4.2, 0.1, 2.0]} />
      </mesh>
      <Prop><Tree position={[0, 0.34, 0]} scale={0.82 + (index % 3) * 0.1} variety={index % 2} /></Prop>
    </group>)}
    {quality !== 'low' && [-88, -64, -40].map((x) => <FlowerBed key={x} position={[x, 0, -36.4]} width={2.4} depth={2.0} seed={x} />)}
    {[-78, -50].map((x) => <Bench key={`bench-car-${x}`} position={[x, 0.3, -36.4]} rotation={Math.PI / 2} />)}
    {[-84, -60, -38].map((x) => <LampPost key={`lamp-car-${x}`} position={[x, 0, -35.2]} intensity={night ? 1 : 0} height={7} double />)}
  </group>
}

function Forecourt({ quality, night }) {
  return <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.055, FORECOURT.centerZ]} receiveShadow material={tiled('forecourt', MAT.paving, 20, 11)}>
      <planeGeometry args={[FORECOURT.width, FORECOURT.depth]} />
    </mesh>
    {/* planting beds either side of the entrance, aligned with the doors */}
    <FlowerBed position={[-9.4, 0, -19.4]} width={4.6} depth={4.6} seed={5} />
    <FlowerBed position={[9.4, 0, -19.4]} width={4.6} depth={4.6} seed={9} />
    {[-1, 1].map((side) => <Prop key={`plaza-tree-${side}`}><Tree position={[side * 16.4, 0, -18.4]} scale={1.05} variety={0} /></Prop>)}
    {/* benches facing the entrance */}
    {[-1, 1].map((side) => <Prop key={`plaza-bench-${side}`}><Bench position={[side * 6.2, 0, -24.6]} rotation={Math.PI} /></Prop>)}
    {/* bollards guarding the pedestrian edge */}
    {[-18, -12, -6, 6, 12, 18].map((x) => <mesh key={`bollard-${x}`} position={[x, 0.55, -38.4]} material={MAT.dark} castShadow>
      <cylinderGeometry args={[0.13, 0.15, 1.1, 12]} />
    </mesh>)}
    {/* drop-off lane and its kerbed island */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[33, 0.04, -26]} receiveShadow material={tiled('drop-off', MAT.asphalt, 4, 6)}>
      <planeGeometry args={[12, 26]} />
    </mesh>
    <mesh position={[24.2, 0.13, -26]} material={MAT.kerb} receiveShadow>
      <boxGeometry args={[0.3, 0.26, 26]} />
    </mesh>
    <Car position={[34, 0, -18]} rotation={0} color="#6f7a72" night={night} />
    {[-16, -2, 14, 30].map((x) => <LampPost key={`lamp-plaza-${x}`} position={[x, 0, -37.4]} intensity={night ? 1 : 0} />)}
    {quality !== 'low' && [-1, 1].map((side) => <Prop key={`hedge-${side}`}><Tree position={[side * 21.6, 0, -34]} scale={0.9} variety={1} /></Prop>)}
    <LampPost position={[7.4, 0, -19.6]} intensity={night ? 1 : 0} height={5.4} double />
    {/* bike stands, bins and a bench by the doors keep the forecourt lived in */}
    <BikeRack position={[-13.6, 0, -24.4]} />
    <BikeRack position={[13.6, 0, -24.4]} rotation={Math.PI} />
    <LitterBin position={[-8.2, 0, -21.4]} />
    <LitterBin position={[8.2, 0, -21.4]} />
    <LitterBin position={[11.9, 0, -33.4]} />
    <TactileStrip position={[-2.6, 0.06, -40.1]} length={2.2} width={0.62} />
    <TactileStrip position={[-2.6, 0.06, -55.6]} length={2.2} width={0.62} />
    <PedestrianSignal position={[2.9, 0, -40.4]} rotation={Math.PI} night={night} />
    <PedestrianSignal position={[2.9, 0, -55.4]} night={night} />
    <BusShelter position={[38, 0, -41.2]} rotation={Math.PI} night={night} />
  </group>
}

function LitterBin({ position }) {
  return <group position={position}>
    <mesh position={[0, 0.44, 0]} material={MAT.dark} castShadow>
      <cylinderGeometry args={[0.24, 0.2, 0.88, 16]} />
    </mesh>
    <mesh position={[0, 0.9, 0]} material={MAT.metal} castShadow>
      <cylinderGeometry args={[0.27, 0.27, 0.07, 16]} />
    </mesh>
    <mesh position={[0, 0.96, 0.02]} material={MAT.dark}>
      <cylinderGeometry args={[0.13, 0.13, 0.03, 12]} />
    </mesh>
    <mesh position={[0, 0.24, 0]} material={MAT.metal}>
      <cylinderGeometry args={[0.23, 0.23, 0.025, 16]} />
    </mesh>
  </group>
}

function BikeRack({ position, rotation = 0 }) {
  return <group position={position} rotation={[0, rotation, 0]}>
    <mesh position={[0, 0.02, 0]} material={MAT.concrete} receiveShadow>
      <boxGeometry args={[1.5, 0.04, 0.6]} />
    </mesh>
    {[-0.42, 0, 0.42].map((x) => <mesh key={x} position={[x, 0.37, 0]} material={MAT.metal} castShadow>
      <torusGeometry args={[0.3, 0.028, 6, 18, Math.PI]} />
    </mesh>)}
  </group>
}

/* Yellow tactile paving with a grid of raised studs at every crossing landing. */
function TactileStrip({ position, rotation = 0, length = 2.2, width = 0.62 }) {
  const studs = useMemo(() => {
    const list = []
    const columns = Math.max(2, Math.round(length / 0.16))
    const rows = Math.max(2, Math.round(width / 0.16))
    for (let column = 0; column < columns; column += 1) {
      for (let row = 0; row < rows; row += 1) {
        list.push({
          x: -length / 2 + 0.09 + column * ((length - 0.18) / (columns - 1)),
          y: 0.028,
          z: -width / 2 + 0.09 + row * ((width - 0.18) / (rows - 1)),
          size: 0.045,
        })
      }
    }
    return list
  }, [length, width])
  return <group position={position} rotation={[0, rotation, 0]}>
    <mesh position={[0, 0.005, 0]} material={MAT.tactile} receiveShadow>
      <boxGeometry args={[length, 0.02, width]} />
    </mesh>
    <Instances items={studs} geometry={UNIT_SPHERE} material={MAT.tactileStud} />
  </group>
}

function PedestrianSignal({ position, rotation = 0, night }) {
  const green = useMemo(() => new MeshStandardMaterial({ color: '#2b3a30', emissive: new Color('#3dff8b'), emissiveIntensity: night ? 2.4 : 0.25, toneMapped: false }), [night])
  const red = useMemo(() => new MeshStandardMaterial({ color: '#3a2a29', emissive: new Color('#ff4a3d'), emissiveIntensity: night ? 2.4 : 0.2, toneMapped: false }), [night])
  return <group position={position} rotation={[0, rotation, 0]}>
    <mesh position={[0, 1.8, 0]} material={MAT.frame} castShadow>
      <cylinderGeometry args={[0.07, 0.09, 3.6, 10]} />
    </mesh>
    <mesh position={[0, 3.25, 0]} material={MAT.dark} castShadow>
      <boxGeometry args={[0.32, 0.72, 0.26]} />
    </mesh>
    <mesh position={[0, 3.42, 0.14]} material={red}>
      <boxGeometry args={[0.15, 0.16, 0.012]} />
    </mesh>
    <mesh position={[0, 3.11, 0.14]} material={green}>
      <boxGeometry args={[0.15, 0.16, 0.012]} />
    </mesh>
    <mesh position={[0, 3.62, 0.13]} material={MAT.frame}>
      <boxGeometry args={[0.38, 0.03, 0.28]} />
    </mesh>
    <mesh position={[0.18, 2.2, 0.06]} material={MAT.dark}>
      <boxGeometry args={[0.12, 0.2, 0.06]} />
    </mesh>
  </group>
}

/* A glazed bus shelter on the road side, with a lit roof and a night panel. */
function BusShelter({ position, rotation = 0, night }) {
  const panel = adBoard(1)
  return <group position={position} rotation={[0, rotation, 0]}>
    <mesh position={[0, 0.03, 0]} material={MAT.concrete} receiveShadow>
      <boxGeometry args={[5.6, 0.06, 2.2]} />
    </mesh>
    {[-2.2, 0, 2.2].map((x) => <mesh key={x} position={[x, 1.34, -0.7]} material={MAT.frame} castShadow>
      <boxGeometry args={[0.09, 2.68, 0.09]} />
    </mesh>)}
    <mesh position={[0, 2.72, -0.05]} material={MAT.frame} castShadow>
      <boxGeometry args={[5.6, 0.1, 2.3]} />
    </mesh>
    <mesh position={[0, 2.65, -0.05]} material={night ? MAT.lightStrip : MAT.frame}>
      <boxGeometry args={[5.0, 0.03, 1.9]} />
    </mesh>
    <mesh position={[0, 1.4, -1.02]} material={MAT.curtainGlass}>
      <boxGeometry args={[5.2, 2.5, 0.04]} />
    </mesh>
    <mesh position={[0, 0.48, -0.58]} material={MAT.wood} castShadow>
      <boxGeometry args={[4.4, 0.08, 0.44]} />
    </mesh>
    {[-1.6, 1.6].map((x) => <mesh key={`leg-${x}`} position={[x, 0.24, -0.58]} material={MAT.metal}>
      <boxGeometry args={[0.08, 0.48, 0.4]} />
    </mesh>)}
    <mesh position={[2.25, 2.0, 0.9]} material={MAT.frame} castShadow>
      <boxGeometry args={[0.08, 1.5, 0.08]} />
    </mesh>
    <mesh position={[2.25, 2.86, 0.9]} material={MAT.dark}>
      <boxGeometry args={[0.95, 0.62, 0.08]} />
    </mesh>
    <mesh position={[2.25, 2.86, 0.95]}>
      <planeGeometry args={[0.86, 0.54]} />
      <meshStandardMaterial map={panel} emissiveMap={panel} emissive="#ffe9c4" emissiveIntensity={night ? 0.9 : 0.25} toneMapped={false} />
    </mesh>
    {night && <pointLight position={[0, 2.5, 0]} intensity={7} distance={7} decay={2} color="#ffe4b8" />}
  </group>
}

/* Rain and snow around the forecourt. Kept in front of the mall facade so the
 * interior never sees precipitation through the roof. */
function Precipitation({ kind = 'rain', count = 700 }) {
  const reference = useRef(null)
  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3)
    const random = seeded(kind === 'snow' ? 71 : 53)
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = (random() - 0.5) * 150
      positions[index * 3 + 1] = random() * 32
      positions[index * 3 + 2] = -76 + random() * 62
    }
    const buffer = new BufferGeometry()
    buffer.setAttribute('position', new Float32BufferAttribute(positions, 3))
    return buffer
  }, [count, kind])
  useFrame((_, delta) => {
    const attribute = reference.current?.geometry?.attributes?.position
    if (!attribute) return
    const array = attribute.array
    const snow = kind === 'snow'
    const step = Math.min(delta, 0.05)
    for (let index = 0; index < count; index += 1) {
      const offset = index * 3
      array[offset + 1] -= (snow ? 1.15 : 12.5) * step * (0.7 + (index % 7) * 0.09)
      if (snow) {
        array[offset] += (Math.sin((array[offset + 1] + index) * 0.7) * 0.5 + 0.9) * step
        array[offset + 2] += Math.cos((array[offset] + index) * 0.35) * step * 0.14
      }
      if (array[offset + 1] < 0) array[offset + 1] += 32
      if (array[offset] > 82) array[offset] = -76
    }
    attribute.needsUpdate = true
  })
  const snow = kind === 'snow'
  return <points ref={reference} geometry={geometry} frustumCulled={false}>
    <pointsMaterial
      map={snow ? FLAKE_SPRITE : null}
      alphaTest={snow ? 0.03 : 0}
      size={snow ? 0.16 : 0.032}
      color={snow ? '#ffffff' : '#bdd6e6'}
      transparent
      opacity={snow ? 0.92 : 0.5}
      depthWrite={false}
      sizeAttenuation
      toneMapped={false}
    />
  </points>
}

/* Drifting leaves in spring and autumn, with a soft sprite so they read as
 * foliage rather than coloured pixels. */
function LeafFall({ season, count = 220 }) {
  const reference = useRef(null)
  const palette = season === 'autumn'
    ? ['#b8642d', '#d18a3c', '#8d4827', '#c9a24d']
    : season === 'spring'
      ? ['#f2c8d6', '#e7e1d2', '#b7cf8d', '#e9a8bd']
      : ['#5d8a4c', '#7fa35c']
  const { geometry, seeds } = useMemo(() => {
    const random = seeded(season === 'autumn' ? 97 : 61)
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const seedList = new Float32Array(count)
    const color = new Color()
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = -90 + random() * 180
      positions[index * 3 + 1] = 2 + random() * 22
      positions[index * 3 + 2] = -128 + random() * 108
      color.set(palette[Math.floor(random() * palette.length)])
      colors[index * 3] = color.r
      colors[index * 3 + 1] = color.g
      colors[index * 3 + 2] = color.b
      seedList[index] = random() * Math.PI * 2
    }
    const buffer = new BufferGeometry()
    buffer.setAttribute('position', new Float32BufferAttribute(positions, 3))
    buffer.setAttribute('color', new Float32BufferAttribute(colors, 3))
    return { geometry: buffer, seeds: seedList }
  }, [count, palette.join(':')])
  useFrame((state, delta) => {
    const attribute = reference.current?.geometry?.attributes?.position
    if (!attribute) return
    const array = attribute.array
    const step = Math.min(delta, 0.05)
    const time = state.clock.elapsedTime
    for (let index = 0; index < count; index += 1) {
      const offset = index * 3
      array[offset + 1] -= (0.55 + (index % 5) * 0.1) * step
      array[offset] += Math.sin(time * 0.8 + seeds[index]) * step * 0.7
      array[offset + 2] += Math.cos(time * 0.5 + seeds[index]) * step * 0.18
      if (array[offset + 1] < 0.1) {
        array[offset + 1] = 20 + (index % 9)
        array[offset] = -90 + ((index * 37) % 180)
      }
    }
    attribute.needsUpdate = true
  })
  if (season === 'winter') return null
  return <points ref={reference} geometry={geometry} frustumCulled={false}>
    <pointsMaterial map={LEAF_SPRITE} alphaTest={0.35} size={0.34} sizeAttenuation vertexColors transparent opacity={0.95} depthWrite={false} toneMapped={false} />
  </points>
}

/* A beech hanger: trunks, layered crowns and a carpet of fallen leaves. The
 * whole grove is instanced, so the extra realism costs three draw calls. */
function BeechGrove({ season, snow = false, quality = 'high', density = 1 }) {
  const crownColor = season === 'autumn'
    ? ['#a85a2c', '#c47b35', '#8b4b29', '#d0a04a']
    : season === 'winter'
      ? ['#6d6659', '#7b7467', '#5d574d']
      : season === 'spring'
        ? ['#5f8f4f', '#7aa55b', '#4f7f47', '#b8c98c']
        : ['#38613a', '#4c7844', '#2c5232', '#60874d']
  const { trunks, crowns, litter, snowCaps } = useMemo(() => {
    const random = seeded(143)
    const trunkItems = []
    const crownItems = []
    const litterItems = []
    const snowItems = []
    const clumps = Math.max(2, Math.round((quality === 'low' ? 3 : 6) * density))
    for (let clump = 0; clump < clumps; clump += 1) {
      const baseX = -180 + clump * 65 + (random() - 0.5) * 24
      const baseZ = -126 - (clump % 3) * 24 - random() * 18
      for (let tree = 0; tree < 4; tree += 1) {
        const x = baseX + (random() - 0.5) * 26
        const z = baseZ + (random() - 0.5) * 18
        const scale = 0.9 + random() * 0.9
        const height = 7.5 * scale
        trunkItems.push({ x, y: height / 2 - 0.2, z, sx: scale, sy: height, sz: scale, color: '#6c5b45' })
        for (let blob = 0; blob < 4; blob += 1) {
          crownItems.push({
            x: x + (random() - 0.5) * 5 * scale,
            y: height - 0.8 + random() * 2.6 * scale,
            z: z + (random() - 0.5) * 5 * scale,
            sx: (2.1 + random() * 1.4) * scale,
            sy: (1.5 + random() * 1.1) * scale,
            sz: (2.1 + random() * 1.4) * scale,
            color: crownColor[Math.floor(random() * crownColor.length)],
          })
        }
        for (let leaf = 0; leaf < 8; leaf += 1) {
          litterItems.push({
            x: x + (random() - 0.5) * 9,
            y: -0.23,
            z: z + (random() - 0.5) * 9,
            rx: -Math.PI / 2,
            ry: random() * Math.PI,
            sx: 0.8 + random() * 0.7,
            sz: 0.8 + random() * 0.7,
            color: season === 'winter' ? '#e7ecec' : season === 'spring' ? '#e7d5c2' : crownColor[Math.floor(random() * crownColor.length)],
          })
        }
        if (snow) snowItems.push({ x, y: height + 1.1, z, sx: 2.6 * scale, sy: 0.35, sz: 2.3 * scale, color: '#f6fafc' })
      }
    }
    return { trunks: trunkItems, crowns: crownItems, litter: litterItems, snowCaps: snowItems }
  }, [crownColor.join(':'), density, quality, snow, season])
  const leafMaterial = useMemo(() => new MeshStandardMaterial({ color: '#ffffff', roughness: 0.94, side: DoubleSide }), [])
  return <group>
    <Instances items={trunks} geometry={UNIT_TRUNK} material={MAT.tint} castShadow />
    <Instances items={crowns} geometry={UNIT_CROWN} material={MAT.tint} castShadow />
    <Instances items={litter} geometry={UNIT_LEAF} material={leafMaterial} />
    {snow && <Instances items={snowCaps} geometry={UNIT_SPHERE} material={MAT.tint} />}
  </group>
}

/* Chalk grassland: hundreds of small blades in one instanced mesh. */
function GrassTufts({ season, count = 420 }) {
  const items = useMemo(() => {
    const random = seeded(211)
    const palette = season === 'winter' ? ['#b9b59d', '#a8ab94'] : season === 'autumn' ? ['#a99157', '#8e8246', '#c2a563'] : ['#7d9a55', '#94a861', '#6e8b4d']
    return Array.from({ length: count }, () => ({
      x: -150 + random() * 300,
      y: -0.2,
      /* Beyond the road: grass should not sprout through the forecourt paving. */
      z: -56 - random() * 140,
      sx: 0.7 + random() * 0.8,
      sy: 0.7 + random() * 0.9,
      sz: 0.7 + random() * 0.8,
      ry: random() * Math.PI,
      color: palette[Math.floor(random() * palette.length)],
    }))
  }, [count, season])
  const geometry = useMemo(() => new CylinderGeometry(0.025, 0.07, 0.6, 3), [])
  return <Instances items={items} geometry={geometry} material={MAT.tint} />
}

/* Each viewpoint carries its own landmark: the Coombe Hill monument, the
 * Ivinghoe beacon, the Magna Carta memorial at Runnymede or a Dunstable trig
 * pillar. All of them stand on their own hill so the skyline stays specific. */
function LandmarkHill({ x, z, radius, height, children }) {
  return <group position={[x, 0, z]}>
    <mesh position={[0, -2, 0]} scale={[radius, height, radius]} material={MAT.grass} receiveShadow>
      <sphereGeometry args={[1, 28, 14]} />
    </mesh>
    <group position={[0, height - 2.2, 0]}>{children}</group>
  </group>
}

/* Coombe Hill: the Edward VII monument, a stone pier under a ball finial. */
function Monument({ snow = false }) {
  return <group>
    <mesh position={[0, 0.55, 0]} material={MAT.stone} castShadow>
      <boxGeometry args={[7.4, 1.1, 7.4]} />
    </mesh>
    <mesh position={[0, 2.15, 0]} material={MAT.stone} castShadow>
      <boxGeometry args={[5.2, 2.4, 5.2]} />
    </mesh>
    <mesh position={[0, 10.55, 0]} material={MAT.stone} castShadow>
      <cylinderGeometry args={[1.05, 1.45, 14, 12]} />
    </mesh>
    <mesh position={[0, 17.85, 0]} material={MAT.stone}>
      <cylinderGeometry args={[1.5, 1.1, 0.8, 12]} />
    </mesh>
    <mesh position={[0, 18.85, 0]} material={MAT.stone}>
      <sphereGeometry args={[0.65, 12, 8]} />
    </mesh>
    {snow && <mesh position={[0, 19.42, 0]} material={MAT.tint}>
      <sphereGeometry args={[0.7, 12, 8]} />
    </mesh>}
  </group>
}

/* Ivinghoe Beacon: the chalk cone, a trig pillar and a low stone cairn. */
function Beacon({ snow = false }) {
  return <group>
    <mesh position={[0, -6.4, 0]} material={MAT.stone} receiveShadow>
      <cylinderGeometry args={[6.6, 13, 10.4, 24]} />
    </mesh>
    <mesh position={[0, -1.4, 0]} material={MAT.stone} receiveShadow>
      <cylinderGeometry args={[4.4, 6.4, 1.8, 20]} />
    </mesh>
    <mesh position={[2.6, 0.85, 0]} material={MAT.frame} castShadow>
      <boxGeometry args={[1.15, 1.5, 1.15]} />
    </mesh>
    <mesh position={[2.6, 1.7, 0]} material={MAT.roadPaint}>
      <boxGeometry args={[1.35, 0.2, 1.35]} />
    </mesh>
    <mesh position={[-1.4, 1.5, 0.6]} material={MAT.stone} castShadow>
      <cylinderGeometry args={[1.7, 2.5, 3, 10]} />
    </mesh>
    {snow && <mesh position={[-1.4, 3.05, 0.6]} material={MAT.tint}>
      <sphereGeometry args={[1.6, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
    </mesh>}
  </group>
}

/* Cooper's Hill: the Magna Carta memorial, a small classical rotunda. */
function Memorial({ snow = false }) {
  const columns = Array.from({ length: 10 }, (_, index) => {
    const angle = (index / 10) * Math.PI * 2
    return { x: Math.cos(angle) * 5.1, z: Math.sin(angle) * 5.1 }
  })
  return <group>
    <mesh position={[0, 0.35, 0]} material={MAT.stone} receiveShadow>
      <cylinderGeometry args={[7, 7.8, 1, 28]} />
    </mesh>
    <mesh position={[0, 1.35, 0]} material={MAT.stone}>
      <cylinderGeometry args={[6.2, 6.6, 1, 28]} />
    </mesh>
    {columns.map((column, index) => <mesh key={index} position={[column.x, 3.3, column.z]} material={MAT.stone} castShadow>
      <cylinderGeometry args={[0.42, 0.48, 3.4, 10]} />
    </mesh>)}
    <mesh position={[0, 5.35, 0]} material={MAT.stone} castShadow>
      <cylinderGeometry args={[6.2, 6.4, 0.7, 28]} />
    </mesh>
    <mesh position={[0, 6.3, 0]} material={MAT.stone}>
      <sphereGeometry args={[4.6, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
    </mesh>
    <mesh position={[0, 2.9, 0]} material={MAT.stone} castShadow>
      <cylinderGeometry args={[1.5, 1.7, 2.6, 12]} />
    </mesh>
    {snow && <mesh position={[0, 6.36, 0]} material={MAT.tint}>
      <sphereGeometry args={[4.65, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
    </mesh>}
  </group>
}

/* Dunstable Downs: an Ordnance Survey trig pillar on the open chalk. */
function TrigPillar({ snow = false }) {
  return <group>
    <mesh position={[0, 0.3, 0]} material={MAT.concrete} receiveShadow>
      <boxGeometry args={[3.6, 0.6, 3.6]} />
    </mesh>
    <mesh position={[0, 1.9, 0]} material={MAT.frame} castShadow>
      <boxGeometry args={[1.4, 2.6, 1.4]} />
    </mesh>
    <mesh position={[0, 3.32, 0]} material={MAT.roadPaint}>
      <boxGeometry args={[1.55, 0.24, 1.55]} />
    </mesh>
    <mesh position={[0.71, 1.8, 0]} rotation={[0, Math.PI / 2, 0]} material={MAT.dark}>
      <planeGeometry args={[0.5, 0.34]} />
    </mesh>
    {snow && <mesh position={[0, 3.47, 0]} material={MAT.tint}>
      <boxGeometry args={[1.6, 0.08, 1.6]} />
    </mesh>}
  </group>
}

const LANDMARK_PARTS = { monument: Monument, beacon: Beacon, memorial: Memorial, trig: TrigPillar }

/* A wooded hilltop like Cooper's Hill: crowns scattered down the slopes so the
 * memorial sits in trees rather than on bare grass. */
function WoodedCrowns({ x, z, radius, height, season = null, snow = false }) {
  const items = useMemo(() => {
    const random = seeded(307)
    const palette = season === 'winter'
      ? ['#6d6659', '#7b7467', '#5d574d']
      : season === 'autumn'
        ? ['#a85a2c', '#c47b35', '#8b4b29', '#d0a04a']
        : season === 'spring'
          ? ['#5f8f4f', '#7aa55b', '#4f7f47', '#b8c98c']
          : ['#38613a', '#4c7844', '#2c5232', '#60874d']
    return Array.from({ length: 54 }, () => {
      const angle = random() * Math.PI * 2
      const distance = radius * (0.16 + random() * 0.84)
      /* Sit the crowns on the sphere surface, not floating above or sunk in. */
      const ratio = Math.min(1, distance / radius)
      const surfaceY = -2 + height * Math.sqrt(Math.max(0, 1 - ratio * ratio))
      return {
        x: Math.cos(angle) * distance,
        y: surfaceY + 1.4 + random() * 1.6,
        z: Math.sin(angle) * distance,
        sx: 3.4 + random() * 2.8,
        sy: 2.6 + random() * 2.2,
        sz: 3.4 + random() * 2.8,
        color: palette[Math.floor(random() * palette.length)],
      }
    })
  }, [height, radius, season])
  return <group position={[x, 0, z]}>
    <Instances items={items} geometry={UNIT_CROWN} material={MAT.tint} castShadow />
    {snow && <Instances items={items.map((item) => ({ ...item, y: item.y + item.sy * 0.55, sx: item.sx * 0.7, sy: 0.5, sz: item.sz * 0.7, color: '#f6fafc' }))} geometry={UNIT_SPHERE} material={MAT.tint} />}
  </group>
}

function ViewpointLandmarks({ snow = false, season = null, viewpoint = VIEWPOINT }) {
  const woodedHill = viewpoint.wooded ? viewpoint.landmarks[0] : null
  return <group>
    {viewpoint.landmarks.map((landmark, index) => {
      const Part = LANDMARK_PARTS[landmark.kind] || Monument
      return <LandmarkHill key={`${landmark.kind}-${index}`} x={landmark.x} z={landmark.z} radius={landmark.radius} height={landmark.height}>
        <Part snow={snow} />
      </LandmarkHill>
    })}
    {woodedHill && <WoodedCrowns x={woodedHill.x} z={woodedHill.z} radius={woodedHill.radius} height={woodedHill.height} season={season} snow={snow} />}
  </group>
}

/* Wet snow lying on the canopy, planters and benches. */
function SnowCaps() {
  return <group>
    <mesh position={[0, 5.14, MALL_FRONT_Z - 2.2]} material={MAT.lightStrip}>
      <boxGeometry args={[15.3, 0.07, 4.55]} />
    </mesh>
    {[-9.4, 9.4].map((x) => <mesh key={`bed-snow-${x}`} position={[x, 0.58, -19.4]} material={MAT.tint}>
      <boxGeometry args={[4.25, 0.06, 4.25]} />
    </mesh>)}
    {[-6.2, 6.2].map((x) => <mesh key={`bench-snow-${x}`} position={[x, 0.72, -24.6]} material={MAT.tint}>
      <boxGeometry args={[1.85, 0.04, 0.51]} />
    </mesh>)}
    <mesh position={[-13.6, 0.1, -24.4]} rotation={[-Math.PI / 2, 0, 0]} material={MAT.tint}>
      <planeGeometry args={[1.7, 0.9]} />
    </mesh>
    <mesh position={[16.4, 0.3, -18.4]} rotation={[-Math.PI / 2, 0, 0]} material={MAT.tint}>
      <planeGeometry args={[3.4, 3.4]} />
    </mesh>
    {[-18, -12, -6, 6, 12, 18].map((x) => <mesh key={`bollard-snow-${x}`} position={[x, 1.1, -38.4]} material={MAT.tint}>
      <cylinderGeometry args={[0.16, 0.2, 0.06, 10]} />
    </mesh>)}
  </group>
}

/* ---------------------------------------------------------------------------
 * Distant landscape: the plain, the river, the foothills and the ridge.
 * ------------------------------------------------------------------------- */
function hillRing({ inner, outer, seed, height, base, color, segments = 84, rings = 8 }) {
  const random = seeded(seed)
  const wobble = Array.from({ length: segments }, () => random())
  const positions = []
  const indices = []
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings
    const radius = inner + (outer - inner) * t ** 1.25
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2
      const ridge = 0.55 + 0.45 * Math.sin(angle * 2.4 + wobble[segment] * 6.28)
      /* Rise from the valley floor: starting the ring above eye level shows its
       * underside as floating green wedges. */
      const y = base + height * t ** 1.45 * ridge
      positions.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
    }
  }
  for (let ring = 0; ring < rings; ring += 1) {
    for (let segment = 0; segment < segments; segment += 1) {
      const next = (segment + 1) % segments
      const a = ring * segments + segment
      const b = ring * segments + next
      const c = (ring + 1) * segments + segment
      const d = (ring + 1) * segments + next
      indices.push(a, c, b, b, c, d)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return <mesh geometry={geometry} material={color} receiveShadow={false} />
}

function StarField({ opacity }) {
  const geometry = useMemo(() => {
    const positions = new Float32Array(420 * 3)
    const random = seeded(41)
    for (let index = 0; index < 420; index += 1) {
      const angle = random() * Math.PI * 2
      const height = 0.12 + random() * 0.78
      const radius = 1180
      const horizontal = Math.cos(Math.asin(height))
      positions[index * 3] = radius * horizontal * Math.cos(angle)
      positions[index * 3 + 1] = radius * height + 40
      positions[index * 3 + 2] = radius * horizontal * Math.sin(angle)
    }
    const buffer = new BufferGeometry()
    buffer.setAttribute('position', new Float32BufferAttribute(positions, 3))
    return buffer
  }, [])
  return <points geometry={geometry} frustumCulled={false}>
    <pointsMaterial size={2.6} sizeAttenuation={false} color="#eef3ff" transparent opacity={opacity} depthWrite={false} fog={false} />
  </points>
}

const SKY_VERTEX = `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const SKY_FRAGMENT = `
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 sunColor;
uniform vec3 sunDirection;
uniform float sunGlow;
uniform float cloudiness;
varying vec3 vWorld;

float cloudNoise(vec2 p) {
  return sin(p.x * 1.7 + sin(p.y * 0.8)) * 0.5
    + sin(p.y * 2.3 - p.x * 0.6) * 0.3
    + sin((p.x + p.y) * 3.7) * 0.2;
}

void main() {
  vec3 direction = normalize(vWorld);
  float height = clamp(direction.y, 0.0, 1.0);
  vec3 color = mix(horizonColor, topColor, pow(height, 0.55));

  /* A broad afterglow, then the disc and its halo. Low sun makes the horizon
     blush pink and gold at both ends of the day. */
  float sunDot = max(dot(direction, normalize(sunDirection)), 0.0);
  float lowSun = smoothstep(0.3, 0.0, abs(direction.y)) * smoothstep(0.0, 0.35, sunDot);
  color = mix(color, sunColor, lowSun * 0.1 * sunGlow);
  color += sunColor * pow(sunDot, 4.0) * 0.05 * sunGlow;
  color += sunColor * pow(sunDot, 28.0) * 0.16 * sunGlow;
  color += sunColor * pow(sunDot, 380.0) * 0.55 * sunGlow;

  /* Thin, wind-stretched cloud bands; the density follows the live weather. */
  float flatness = smoothstep(0.02, 0.22, direction.y);
  vec2 cloudUv = direction.xz / max(0.09, direction.y + 0.16);
  float cloud = smoothstep(0.25, 0.95, cloudNoise(cloudUv * 1.15) * 0.5 + 0.5);
  vec3 cloudTint = mix(horizonColor, sunColor, 0.24);
  color = mix(color, cloudTint * (0.72 + height * 0.55), cloud * flatness * cloudiness * 0.55);

  gl_FragColor = vec4(color, 1.0);
}
`

export default function MallExterior({ sky, quality = 'high', mallLength = 40, floors = [], project, showEnvelope = false, weather = null, season = null, viewpoint = VIEWPOINT }) {
  const uniforms = useMemo(() => ({
    topColor: { value: new Color(sky.skyTop) },
    horizonColor: { value: new Color(sky.skyHorizon) },
    sunColor: { value: new Color(sky.sunColor || '#fff1d6') },
    sunDirection: { value: new Vector3(...(sky.sunPosition || [8, 26, 12])).normalize() },
    sunGlow: { value: sky.phase === 'dawn' || sky.phase === 'golden' || sky.phase === 'dusk' ? 0.95 : sky.phase === 'night' ? 0.16 : 0.45 },
    cloudiness: { value: Math.max(0.2, Math.min(0.9, weather?.cloudCover ?? 0.3)) },
  }), [sky.skyTop, sky.skyHorizon, sky.sunColor, sky.sunPosition?.join(':'), sky.phase, weather?.cloudCover])

  const night = sky.phase === 'night'
  const high = quality === 'high'
  /* Season is visible on the ground, not just in the sky: spring greens, a
   * bleached summer meadow, autumn straw and a snow-pale winter field. */
  const seasonTint = season === 'winter' ? '#dbe6e9' : season === 'autumn' ? '#cda76f' : season === 'spring' ? '#cfe3b6' : '#ffffff'
  const grassMaterial = useMemo(() => {
    const material = MAT.grass.clone()
    material.color = new Color(seasonTint)
    return material
  }, [seasonTint])
  const fieldMaterial = useMemo(() => {
    const material = MAT.grassField.clone()
    material.color = material.color.clone().lerp(new Color(seasonTint), 0.45)
    return material
  }, [seasonTint])
  const hillsMaterial = useMemo(() => {
    const material = HILL_MATERIAL.clone()
    if (season === 'winter') material.color.set('#8b9b9c')
    else if (season === 'autumn') material.color.set('#7e6a40')
    else if (season === 'spring') material.color.set('#628041')
    return material
  }, [season])
  const precipitationKind = weather && (weather.kind === 'snow' || weather.kind === 'storm' || weather.kind === 'rain') ? (weather.kind === 'snow' ? 'snow' : 'rain') : null
  const snowy = season === 'winter' || weather?.kind === 'snow'
  const snowfall = precipitationKind === 'snow' || (season === 'winter' && !precipitationKind)
  const chalkMaterial = useMemo(() => {
    const material = HILL_MATERIAL.clone()
    material.color.set(season === 'winter' ? '#cfd8d2' : season === 'autumn' ? '#8f8054' : '#93a07c')
    return material
  }, [season])

  return <group>
    <mesh scale={[-1, 1, 1]} renderOrder={-2} frustumCulled={false}>
      <sphereGeometry args={[1400, 32, 16]} />
      <shaderMaterial
        side={BackSide}
        depthWrite={false}
        fog={false}
        toneMapped={false}
        uniforms={uniforms}
        vertexShader={SKY_VERTEX}
        fragmentShader={SKY_FRAGMENT}
      />
    </mesh>
    {sky.stars > 0 && <StarField opacity={sky.stars} />}

    {/* meadow and farmland instead of one pale plane */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.3, -60]} receiveShadow material={tiled(`meadow-${season || 'summer'}`, grassMaterial, 260, 260)}>
      <planeGeometry args={[2600, 2600]} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-190, -0.24, -80]} receiveShadow material={tiled(`field-a-${season || 'summer'}`, fieldMaterial, 40, 90)}>
      <planeGeometry args={[150, 320]} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[186, -0.24, -110]} receiveShadow material={tiled(`field-b-${season || 'summer'}`, fieldMaterial, 40, 90)}>
      <planeGeometry args={[130, 300]} />
    </mesh>
    {hillRing({ inner: 210, outer: 760, seed: 5, base: -1, height: 46, color: hillsMaterial })}
    {hillRing({ inner: 620, outer: 1180, seed: 17, base: 4, height: 105, color: RIDGE_MATERIAL, segments: 68, rings: 6 })}

    {/* the chalk escarpment (or wooded ridge) and the viewpoint's landmarks */}
    {viewpoint.chalk && hillRing({ inner: 520, outer: 1150, seed: 23, base: 2, height: 58, color: chalkMaterial, segments: 76, rings: 7 })}
    <ViewpointLandmarks snow={snowy} season={season} viewpoint={viewpoint} />
    <BeechGrove season={season} snow={snowy} quality={quality} density={viewpoint.treeDensity} />
    <GrassTufts season={season} count={quality === 'low' ? 140 : quality === 'medium' ? 280 : 460} />
    {season !== 'winter' && <LeafFall season={season} count={quality === 'low' ? 80 : quality === 'medium' ? 160 : 260} />}
    {snowy && quality !== 'low' && <SnowCaps />}

    <Road />
    <CarPark night={night} quality={quality} />
    <Forecourt quality={quality} night={night} season={season} />
    {snowfall && quality !== 'low' && <Precipitation kind="snow" count={quality === 'high' ? 1200 : 600} />}
    {precipitationKind === 'rain' && quality !== 'low' && <Precipitation kind="rain" count={quality === 'high' ? 900 : 450} />}
    {showEnvelope && <MallEnvelope mallLength={mallLength} floors={floors} name={project?.name} night={night} snow={snowy} viewpoint={viewpoint} />}

    <PylonSign mallName={project?.name} night={night} viewpoint={viewpoint} />

    <Car position={[-21, 0, ROAD_Z - 2.4]} rotation={Math.PI / 2} color="#8c9298" night={night} />
    <Car position={[26, 0, ROAD_Z + 2.4]} rotation={-Math.PI / 2} color="#5f6a63" night={night} />
  </group>
}
