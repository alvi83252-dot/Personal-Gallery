import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { BoxGeometry, CanvasTexture, DoubleSide, Object3D, SRGBColorSpace } from 'three'
import {
  ESCALATOR,
  FLOOR_HEIGHT,
  getEscalatorBottomZ,
  getEscalatorGap,
  getEscalatorTopZ,
  getShopWorldPosition,
} from './mallLayout.js'
import { applyUv1, getSurfaceMaterial } from './materialsLibrary.js'
import { MAT, shopDepth } from './mallScenery.jsx'

/* ---------------------------------------------------------------------------
 * Interior architecture (phase 2) built from the shared PBR library.
 *
 * Everything here is structure or furniture that the shop system does not own:
 * a structural frame with marble-clad columns, soffits with light coves, the
 * escalator bank, the skylight's secondary steelwork, seating clusters, hanging
 * wayfinding and atrium pendants. Shop floors, shelf IDs, schedules and the
 * glass lift stay with their existing modules.
 * ------------------------------------------------------------------------- */

const COLUMN_X = 3.95

const boxCache = new Map()
function box(w, h, d) {
  const key = `${w}:${h}:${d}`
  if (!boxCache.has(key)) boxCache.set(key, applyUv1(new BoxGeometry(w, h, d)))
  return boxCache.get(key)
}

function Surface({
  preset = 'plaster',
  quality = 'high',
  size = [1, 1, 1],
  repeat = [1, 1],
  color = null,
  roughness = null,
  metalness = null,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  geometry = null,
  castShadow = false,
  receiveShadow = true,
  children = null,
}) {
  const material = useMemo(
    () => getSurfaceMaterial(preset, { quality, repeatX: repeat[0], repeatY: repeat[1], color, roughness, metalness }),
    [preset, quality, repeat[0], repeat[1], color, roughness, metalness],
  )
  return <mesh
    geometry={geometry || box(...size)}
    material={material}
    position={position}
    rotation={rotation}
    castShadow={castShadow}
    receiveShadow={receiveShadow}
  >{children}</mesh>
}

/* ---------------------------------------------------------------------------
 * Structural frame: columns, capitals, floor-edge beams and cross beams.
 * ------------------------------------------------------------------------- */
function Structure({ floors, mallLength, quality }) {
  const floorCount = Math.max(1, floors.length)
  const skylightY = (floorCount - 1) * FLOOR_HEIGHT + 4.5
  const columnZ = useMemo(() => {
    const list = []
    for (let z = -6.5; z <= mallLength - 10.5; z += 11) list.push(z)
    return list
  }, [mallLength])

  return <group>
    {columnZ.map((z) => [-COLUMN_X, COLUMN_X].map((x) => <group key={`column-${x}-${z}`} position={[x, 0, z]}>
      <Surface
        preset="marble"
        quality={quality}
        size={[0.62, skylightY - 0.34, 0.62]}
        repeat={[1, skylightY / 2.6]}
        position={[0, (skylightY - 0.34) / 2 + 0.17, 0]}
        castShadow
      />
      <mesh position={[0, 0.16, 0]} material={MAT.bronze} castShadow>
        <boxGeometry args={[0.86, 0.32, 0.86]} />
      </mesh>
      <mesh position={[0, skylightY - 0.2, 0]} material={MAT.bronze}>
        <boxGeometry args={[0.82, 0.18, 0.82]} />
      </mesh>
      {/* bronze reveal strip down each face */}
      {[0, Math.PI / 2].map((rotation) => <mesh key={rotation} position={[0, skylightY / 2, 0]} rotation={[0, rotation, 0]} material={MAT.bronze}>
        <boxGeometry args={[0.7, skylightY - 0.6, 0.02]} />
      </mesh>)}
    </group>))}

    {/* beams under each balcony slab, plus the roof frame */}
    {Array.from({ length: floorCount }, (_, index) => index).filter((index) => index > 0).map((index) => {
      const y = index * FLOOR_HEIGHT - 0.52
      return <group key={`beam-${index}`}>
        {[-COLUMN_X, COLUMN_X].map((x) => <Surface
          key={`edge-${x}`}
          preset="concrete"
          quality={quality}
          size={[0.36, 0.34, mallLength - 2]}
          repeat={[1, (mallLength - 2) / 3]}
          position={[x, y, mallLength / 2 - 10]}
          castShadow
        />)}
        {columnZ.map((z) => [-1, 1].map((side) => <Surface
          key={`cross-${side}-${z}`}
          preset="concrete"
          quality={quality}
          size={[2.9, 0.3, 0.3]}
          repeat={[2, 1]}
          position={[side * 5.35, y, z]}
          castShadow
        />))}
      </group>
    })}

    {/* roof beams spanning the atrium above the skylight glazing */}
    <group>
      <Surface preset="metal" quality={quality} size={[0.2, 0.2, mallLength]} repeat={[1, mallLength / 2]} position={[0, skylightY + 0.16, mallLength / 2 - 10]} castShadow />
      {[-3.5, -1.75, 1.75, 3.5].map((x) => <Surface key={x} preset="metal" quality={quality} size={[0.14, 0.16, mallLength]} repeat={[1, mallLength / 2]} position={[x, skylightY + 0.1, mallLength / 2 - 10]} />)}
      {Array.from({ length: Math.max(3, Math.round(mallLength / 5.5)) }, (_, index) => <Surface
        key={`purlin-${index}`}
        preset="metal"
        quality={quality}
        size={[7.4, 0.14, 0.14]}
        position={[0, skylightY + 0.22, -9 + index * 5.5]}
      />)}
    </group>

    {/* the two atrium-plan end walls are glazed screens in real malls: add a
        slim bronze trim so the shell reads as a finished structure */}
    {[-1, 1].map((side) => <mesh key={`trim-${side}`} position={[side * 3.52, skylightY / 2, mallLength / 2 - 10]} material={MAT.bronze}>
      <boxGeometry args={[0.05, skylightY, 0.05]} />
    </mesh>)}
  </group>
}

/* ---------------------------------------------------------------------------
 * Ceilings: plaster soffits over each balcony, recessed linear light coves and
 * a shadow gap where the soffit meets the shopfront fascia.
 * ------------------------------------------------------------------------- */
function Ceilings({ floors, mallLength, quality, night }) {
  const floorCount = Math.max(1, floors.length)
  const span = mallLength - 3
  const centerZ = mallLength / 2 - 10
  const detailed = quality !== 'low'

  return <group>
    {floors.map((floor, index) => {
      const levelY = index * FLOOR_HEIGHT
      const topFloor = index === floorCount - 1
      /* The top floor keeps the roof soffit and the skylight instead of a low
       * suspended ceiling, so shop signs and the glazing are not cut off. */
      if (topFloor) {
        return <pointLight
          key={`ceiling-${floor.id}`}
          position={[0, levelY + 3.8, centerZ]}
          intensity={quality === 'high' ? 18 : 14}
          distance={Math.max(18, mallLength * 0.5)}
          decay={2}
          color={night ? '#ffd9a8' : '#fff1d8'}
        />
      }
      const ceilingY = levelY + 4.72
      return <group key={`ceiling-${floor.id}`}>
        {[-1, 1].map((side) => <group key={side}>
          <Surface
            preset="plaster"
            quality={quality}
            size={[2.4, 0.1, span]}
            repeat={[3, span / 2.6]}
            position={[side * 4.72, ceilingY, centerZ]}
            receiveShadow
          />
          {/* shadow gap at the balcony edge */}
          <mesh position={[side * 3.53, ceilingY - 0.03, centerZ]} material={MAT.dark}>
            <boxGeometry args={[0.06, 0.08, span]} />
          </mesh>
          {/* recessed light cove: channel, diffuser and warm wash */}
          <mesh position={[side * 3.66, ceilingY - 0.055, centerZ]} material={MAT.dark}>
            <boxGeometry args={[0.2, 0.06, span]} />
          </mesh>
          <mesh position={[side * 3.66, ceilingY - 0.088, centerZ]} material={night ? MAT.light : MAT.lightCool}>
            <boxGeometry args={[0.16, 0.02, span]} />
          </mesh>
          {detailed && [0.3, 0.74].map((fraction) => <mesh key={fraction} position={[side * 4.35, ceilingY - 0.06, centerZ - span / 2 + span * fraction]} material={MAT.dark}>
            <boxGeometry args={[0.3, 0.045, 1.5]} />
          </mesh>)}
          {detailed && [0.3, 0.74].map((fraction) => <mesh key={`down-${fraction}`} position={[side * 4.35, ceilingY - 0.09, centerZ - span / 2 + span * fraction]} material={MAT.light}>
            <boxGeometry args={[0.26, 0.02, 1.4]} />
          </mesh>)}
        </group>)}
        {/* one wash light per level keeps the corridor from going flat without
            adding a light per metre */}
        {quality !== 'low' && <pointLight
          position={[0, ceilingY - 0.5, centerZ]}
          intensity={quality === 'high' ? 22 : 15}
          distance={Math.max(18, mallLength * 0.5)}
          decay={2}
          color={night ? '#ffd9a8' : '#fff1d8'}
        />}
      </group>
    })}
  </group>
}

/* ---------------------------------------------------------------------------
 * Escalators
 * ------------------------------------------------------------------------- */
function Steps({ count, bottomZ, topZ, floorY, material }) {
  const reference = useRef(null)
  useLayoutEffect(() => {
    const mesh = reference.current
    if (!mesh) return
    const dummy = new Object3D()
    const run = bottomZ - topZ
    for (let index = 0; index < count; index += 1) {
      const t = index / (count - 1)
      dummy.position.set(0, floorY + t * FLOOR_HEIGHT + 0.02, bottomZ - t * run)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mesh.setMatrixAt(index, dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [bottomZ, topZ, floorY, count])
  return <instancedMesh ref={reference} args={[box(1.16, 0.08, 0.3), material, count]} castShadow receiveShadow />
}

function EscalatorFlight({ x, bottomZ, topZ, floorY, quality, down = false }) {
  const rise = FLOOR_HEIGHT
  const run = bottomZ - topZ
  const angle = Math.atan2(rise, run)
  const flightLength = Math.hypot(rise, run)
  const midZ = (bottomZ + topZ) / 2
  const midY = floorY + rise / 2
  const stepMaterial = useMemo(
    () => getSurfaceMaterial('metal', { quality, repeatX: 2, repeatY: 8, metalness: 0.72, roughness: 0.38 }),
    [quality],
  )
  const sideGlass = MAT.balustrade

  return <group position={[x, 0, 0]}>
    {/* inclined truss body, kept below the tread line, and its dark soffit */}
    <mesh position={[0, midY - 0.32, midZ]} rotation={[angle, 0, 0]} material={MAT.frame} castShadow receiveShadow>
      <boxGeometry args={[1.3, 0.52, flightLength]} />
    </mesh>
    <mesh position={[0, midY - 0.62, midZ]} rotation={[angle, 0, 0]} material={MAT.dark}>
      <boxGeometry args={[1.34, 0.12, flightLength]} />
    </mesh>
    {/* bronze cladding bands */}
    {[-1, 1].map((side) => <mesh key={`clad-${side}`} position={[side * 0.66, midY - 0.36, midZ]} rotation={[angle, 0, 0]} material={MAT.bronze}>
      <boxGeometry args={[0.05, 0.4, flightLength]} />
    </mesh>)}

    <Steps count={30} bottomZ={bottomZ} topZ={topZ} floorY={floorY} material={stepMaterial} />

    {/* glass balustrades with bronze handrails */}
    {[-1, 1].map((side) => <group key={`rail-${side}`}>
      <mesh position={[side * 0.66, midY + 0.92, midZ]} rotation={[angle, 0, 0]} material={sideGlass}>
        <boxGeometry args={[0.02, 0.86, flightLength]} />
      </mesh>
      <mesh position={[side * 0.66, midY + 1.4, midZ]} rotation={[angle, 0, 0]} material={MAT.bronze} castShadow>
        <boxGeometry args={[0.1, 0.07, flightLength + 0.12]} />
      </mesh>
      <mesh position={[side * 0.66, midY + 0.52, midZ]} rotation={[angle, 0, 0]} material={MAT.bronze}>
        <boxGeometry args={[0.08, 0.05, flightLength]} />
      </mesh>
      <mesh position={[side * 0.66, midY + 0.42, midZ]} rotation={[angle, 0, 0]} material={MAT.lightCool}>
        <boxGeometry args={[0.04, 0.04, flightLength]} />
      </mesh>
    </group>)}

    {/* top and bottom landing plates with comb strips */}
    <mesh position={[0, floorY + rise + 0.05, topZ - 1.15]} material={MAT.metal} castShadow receiveShadow>
      <boxGeometry args={[1.4, 0.1, 2.3]} />
    </mesh>
    <mesh position={[0, floorY + 0.05, bottomZ + 0.9]} material={MAT.metal} castShadow receiveShadow>
      <boxGeometry args={[1.4, 0.1, 1.8]} />
    </mesh>
    {[topZ - 2.22, bottomZ + 1.74].map((z, index) => <mesh key={z} position={[0, floorY + (index === 0 ? rise : 0) + 0.11, z]} material={MAT.bronze}>
      <boxGeometry args={[1.22, 0.04, 0.12]} />
    </mesh>)}
    {/* direction indicator at both ends */}
    <mesh position={[0.66, floorY + rise + 0.22, topZ - 2.1]} material={down ? MAT.light : MAT.lightCool}>
      <boxGeometry args={[0.34, 0.05, 0.04]} />
    </mesh>
    <mesh position={[-0.66, floorY + 0.22, bottomZ + 1.7]} material={down ? MAT.lightCool : MAT.light}>
      <boxGeometry args={[0.34, 0.05, 0.04]} />
    </mesh>
  </group>
}

export function Escalators({ floors, mallLength, quality }) {
  if (floors.length < 2) return null
  return <group>
    {floors.slice(0, -1).map((floor, index) => {
      const floorY = index * FLOOR_HEIGHT
      const bottomZ = getEscalatorBottomZ(mallLength, index)
      const topZ = getEscalatorTopZ(mallLength, index)
      return <group key={`escalator-${floor.id}`}>
        <EscalatorFlight x={ESCALATOR.lanes[0]} bottomZ={bottomZ} topZ={topZ} floorY={floorY} quality={quality} />
        <EscalatorFlight x={ESCALATOR.lanes[1]} bottomZ={bottomZ} topZ={topZ} floorY={floorY} quality={quality} down />
      </group>
    })}
  </group>
}

/* ---------------------------------------------------------------------------
 * Atrium pendants: a bronze stem and a lit drum, hung from the skylight frame.
 * ------------------------------------------------------------------------- */
function Pendants({ floors, mallLength, quality, night }) {
  const floorCount = Math.max(1, floors.length)
  const topY = (floorCount - 1) * FLOOR_HEIGHT + 4.5
  const positions = useMemo(() => {
    const list = []
    const count = Math.max(3, Math.min(8, Math.floor(mallLength / 9)))
    for (let index = 0; index < count; index += 1) {
      const z = -6 + ((mallLength - 4) / Math.max(1, count - 1)) * index
      if (z > mallLength - 12) continue
      list.push(z)
    }
    return list
  }, [mallLength])
  const lit = quality === 'high' ? Math.min(2, positions.length) : 0

  return <group>
    {positions.map((z, index) => <group key={`pendant-${z}`} position={[0, 0, z]}>
      <mesh position={[0, topY - 0.75, 0]} material={MAT.bronze}>
        <cylinderGeometry args={[0.025, 0.025, 1.5, 6]} />
      </mesh>
      <mesh position={[0, topY - 1.62, 0]} material={MAT.bronze} castShadow>
        <cylinderGeometry args={[0.4, 0.46, 0.34, 20, 1, true]} />
      </mesh>
      <mesh position={[0, topY - 1.79, 0]} material={night ? MAT.light : MAT.lightCool}>
        <cylinderGeometry args={[0.34, 0.34, 0.04, 20]} />
      </mesh>
      <mesh position={[0, topY - 1.46, 0]} material={MAT.bronze}>
        <torusGeometry args={[0.4, 0.024, 6, 24]} />
      </mesh>
      {index < lit && <pointLight position={[0, topY - 1.9, 0]} intensity={16} distance={13} decay={2} color="#ffdfb0" />}
    </group>)}
  </group>
}

/* ---------------------------------------------------------------------------
 * Seating: a cafe cluster on the ground floor and lounge chairs on the upper
 * galleries. Geometry is repeated by component, not instanced, because there
 * are only a handful of sets and the material count is shared.
 * ------------------------------------------------------------------------- */
function Chair({ position, rotation = 0, quality, accent = false }) {
  return <group position={position} rotation={[0, rotation, 0]}>
    <Surface preset="wood" quality={quality} size={[0.46, 0.06, 0.44]} repeat={[1, 1]} position={[0, 0.44, 0]} castShadow />
    <Surface preset="wood" quality={quality} size={[0.46, 0.44, 0.05]} repeat={[1, 1]} position={[0, 0.66, -0.2]} rotation={[-0.12, 0, 0]} castShadow />
    {[[-0.18, -0.17], [0.18, -0.17], [-0.18, 0.17], [0.18, 0.17]].map(([x, z]) => <mesh key={`${x}${z}`} position={[x, 0.21, z]} material={accent ? MAT.bronze : MAT.metal}>
      <cylinderGeometry args={[0.018, 0.018, 0.44, 6]} />
    </mesh>)}
  </group>
}

function CafeTable({ position, quality }) {
  return <group position={position}>
    <Surface preset="marble" quality={quality} size={[0.86, 0.06, 0.86]} repeat={[1, 1]} position={[0, 0.72, 0]} castShadow receiveShadow />
    <mesh position={[0, 0.36, 0]} material={MAT.bronze}>
      <cylinderGeometry args={[0.05, 0.06, 0.72, 10]} />
    </mesh>
    <mesh position={[0, 0.03, 0]} material={MAT.bronze}>
      <cylinderGeometry args={[0.3, 0.32, 0.045, 18]} />
    </mesh>
    {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((rotation, index) => (index < 2
      ? <Chair key={rotation} position={[Math.sin(rotation) * 0.68, 0, Math.cos(rotation) * 0.68]} rotation={rotation + Math.PI} quality={quality} />
      : null))}
  </group>
}

export function SeatingAreas({ floors, mallLength, quality }) {
  const cafeZ = mallLength - 17
  const upper = floors.slice(1)
  return <group>
    {[-2.1, 0, 2.1].map((x) => <CafeTable key={`cafe-${x}`} position={[x, 0, cafeZ]} quality={quality} />)}
    {[-4.85, 4.85].map((x) => <mesh key={`sofa-${x}`} position={[x, 0.42, cafeZ + 3.2]} castShadow receiveShadow>
      <boxGeometry args={[1.5, 0.42, 0.62]} />
      <meshStandardMaterial color="#7d8a6d" roughness={0.95} />
    </mesh>)}
    {upper.map((floor, index) => {
      const levelY = (index + 1) * FLOOR_HEIGHT
      const z = Math.max(4, mallLength * 0.5)
      return <group key={`lounge-${floor.id}`}>
        {[-1, 1].map((side) => <group key={side} position={[side * 4.95, levelY, z]}>
          <Surface preset="wood" quality={quality} size={[0.72, 0.08, 1.5]} repeat={[1, 2]} position={[0, 0.42, 0]} castShadow receiveShadow />
          <Surface preset="wood" quality={quality} size={[0.08, 0.5, 1.5]} repeat={[1, 2]} position={[side * 0.32, 0.66, 0]} castShadow />
          <mesh position={[0, 0.2, 0]} material={MAT.metal}>
            <boxGeometry args={[0.6, 0.36, 1.3]} />
          </mesh>
        </group>)}
        <Surface preset="marble" quality={quality} size={[0.9, 0.06, 0.9]} repeat={[1, 1]} position={[0, 0.5, z]} />
      </group>
    })}
    {/* gallery planters, clear of the walking line */}
    {upper.map((floor, index) => {
      const levelY = (index + 1) * FLOOR_HEIGHT
      return [-1, 1].map((side) => <group key={`gallery-planter-${floor.id}-${side}`} position={[side * 5.75, levelY, Math.max(6, mallLength * 0.32)]}>
        <mesh position={[0, 0.24, 0]} material={MAT.stone} castShadow>
          <cylinderGeometry args={[0.36, 0.32, 0.48, 16]} />
        </mesh>
        <mesh position={[0, 0.49, 0]} material={MAT.soil}>
          <cylinderGeometry args={[0.3, 0.3, 0.03, 16]} />
        </mesh>
        {[0, 0.14, -0.12].map((offset, plantIndex) => <mesh key={plantIndex} position={[offset, 0.68 + (plantIndex % 2) * 0.14, offset * 0.6]} material={plantIndex % 2 ? MAT.foliageLight : MAT.foliage}>
          <icosahedronGeometry args={[0.26 + plantIndex * 0.03, 1]} />
        </mesh>)}
      </group>)
    })}
  </group>
}

/* ---------------------------------------------------------------------------
 * Hanging wayfinding signs. Text is rasterised once per floor name.
 * ------------------------------------------------------------------------- */
function useSignTexture(title, subtitle) {
  const texture = useMemo(() => {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 256
    const context = canvas.getContext('2d')
    context.fillStyle = '#1c262b'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = '#c9a66b'
    context.fillRect(0, 0, 14, canvas.height)
    context.fillStyle = '#f5efe2'
    context.font = '600 84px "DM Sans", Arial, sans-serif'
    context.textAlign = 'left'
    context.textBaseline = 'middle'
    context.fillText(title.toUpperCase(), 62, subtitle ? 100 : 128, 880)
    if (subtitle) {
      context.fillStyle = '#c9a66b'
      context.font = '500 36px "DM Sans", Arial, sans-serif'
      context.fillText(subtitle.toUpperCase(), 62, 182, 880)
    }
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    return map
  }, [title, subtitle])
  useEffect(() => () => texture?.dispose(), [texture])
  return texture
}

function HangingSign({ position, title, subtitle, quality }) {
  const texture = useSignTexture(title, subtitle)
  return <group position={position}>
    {[-0.9, 0.9].map((x) => [-1, 1].map((z) => <mesh key={`${x}-${z}`} position={[x, 0.5, z * 0.045]} material={MAT.metal}>
      <cylinderGeometry args={[0.014, 0.014, 1, 5]} />
    </mesh>))}
    <mesh position={[0, 0, 0]} material={MAT.dark}>
      <boxGeometry args={[3.28, 0.86, 0.06]} />
    </mesh>
    {[0, Math.PI].map((rotation, index) => <mesh key={rotation} position={[0, 0, index === 0 ? 0.035 : -0.035]} rotation={[0, rotation, 0]}>
      <planeGeometry args={[3.2, 0.8]} />
      <meshBasicMaterial map={texture} toneMapped={false} side={DoubleSide} />
    </mesh>)}
    {[-1.35, 1.35].map((x) => <mesh key={`edge-${x}`} position={[x, 0, 0]} material={MAT.bronze}>
      <boxGeometry args={[0.06, 0.9, 0.08]} />
    </mesh>)}
  </group>
}

export function Wayfinding({ floors, mallLength, shops, quality }) {
  const floorCount = Math.max(1, floors.length)
  const names = useMemo(() => {
    const list = (shops || []).map((shop) => shop.name).filter(Boolean)
    return list.slice(0, 3).join(' · ')
  }, [shops])
  return <group>
    {floors.map((floor, index) => {
      const levelY = index * FLOOR_HEIGHT
      const topFloor = index === floorCount - 1
      const y = levelY + (topFloor ? 3 : 3.5)
      const z = Math.max(5, mallLength * 0.3)
      return <group key={`wayfinding-${floor.id}`}>
        <HangingSign position={[0, y, z]} title={floor.name || `Level ${index + 1}`} subtitle={topFloor ? names : 'Shops · Dining · Escalators'} quality={quality} />
        {mallLength > 40 && <HangingSign position={[0, y, z + mallLength * 0.34]} title={floor.name || `Level ${index + 1}`} subtitle="Lifts · Escalators · Services" quality={quality} />}
      </group>
    })}
  </group>
}

/* ---------------------------------------------------------------------------
 * Window displays: two low plinths in the shopfront glazing help each unit read
 * as a merchandised store rather than an empty box. They are decorative only
 * and never carry a shelf ID.
 * ------------------------------------------------------------------------- */
export function ShopWindowDisplays({ project, quality }) {
  return <group>
    {(project.shops || []).map((shop) => {
      const [x, y, z] = getShopWorldPosition(project, shop)
      const side = x < 0 ? 1 : -1
      const facadeX = x + side * 2.85
      const depth = shopDepth(shop)
      const displayZ = depth > 0 ? 2.2 : 2.2
      return [-1, 1].map((offset) => <group key={`${shop.id}-${offset}`} position={[facadeX, y, z + offset * displayZ]}>
        <Surface preset="marble" quality={quality} size={[0.6, 0.9, 0.6]} repeat={[1, 2]} position={[0, 0.63, 0]} castShadow receiveShadow />
        <mesh position={[0, 1.14, 0]} material={MAT.bronze}>
          <cylinderGeometry args={[0.16, 0.2, 0.12, 14]} />
        </mesh>
        <mesh position={[0, 1.3, 0]} castShadow>
          <sphereGeometry args={[0.15, 16, 12]} />
          <meshPhysicalMaterial color="#dfe9e4" roughness={0.18} metalness={0.15} clearcoat={1} clearcoatRoughness={0.1} />
        </mesh>
        <mesh position={[0, 1.09, 0]} material={MAT.light}>
          <cylinderGeometry args={[0.19, 0.19, 0.02, 14]} />
        </mesh>
      </group>)
    })}
  </group>
}

/* ---------------------------------------------------------------------------
 * Entry point used by the scene.
 * ------------------------------------------------------------------------- */
export default function MallInterior({
  project,
  floors,
  mallLength,
  quality = 'high',
  showCeiling = true,
  night = false,
}) {
  return <group>
    <Structure floors={floors} mallLength={mallLength} quality={quality} />
    {showCeiling && <Ceilings floors={floors} mallLength={mallLength} quality={quality} night={night} />}
    <Escalators floors={floors} mallLength={mallLength} quality={quality} />
    <Pendants floors={floors} mallLength={mallLength} quality={quality} night={night} />
    <SeatingAreas floors={floors} mallLength={mallLength} quality={quality} />
    <Wayfinding floors={floors} mallLength={mallLength} shops={project?.shops} quality={quality} />
    <ShopWindowDisplays project={project} quality={quality} />
  </group>
}
