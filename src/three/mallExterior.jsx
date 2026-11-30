import { Component, Suspense, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { BackSide, BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three'
import { FINIS } from '../data/finis.js'
import FinisBuildings from './finisVillage.jsx'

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
 * Outside the mall.
 *
 * The entrance opens onto Finiș, Bihor: the commune's real buildings, raised as
 * 3D models from surveyed footprints, the Crișul Negru, the Codru-Moma hills on
 * the horizon, and the DJ 764 road through the village.
 * ------------------------------------------------------------------------- */

const std = (color, options = {}) => new MeshStandardMaterial({ color, ...options })

const MAT = {
  meadow: std('#7c8f5b', { roughness: 1 }),
  pasture: std('#8b9c62', { roughness: 1 }),
  field: std('#b9a95f', { roughness: 1 }),
  ploughed: std('#7d6748', { roughness: 1 }),
  hill: std('#5d7247', { roughness: 1 }),
  forest: std('#3f5a3b', { roughness: 1 }),
  mountain: std('#7d8fa0', { roughness: 1 }),
  asphalt: std('#3f4247', { roughness: 0.85 }),
  asphaltEdge: std('#6c6f70', { roughness: 0.9 }),
  concrete: std('#b9b5aa', { roughness: 0.9 }),
  kerb: std('#cfcabc', { roughness: 0.85 }),
  paving: std('#c4beb0', { roughness: 0.92 }),
  plaster: std('#efe8d8', { roughness: 0.94 }),
  plasterBlue: std('#dfe7e4', { roughness: 0.94 }),
  plasterOchre: std('#e8d3ab', { roughness: 0.94 }),
  roofTile: std('#96513c', { roughness: 0.82 }),
  roofTileDark: std('#7a3f31', { roughness: 0.82 }),
  roofMetal: std('#5c666d', { roughness: 0.5, metalness: 0.4 }),
  churchRoof: std('#3f4a52', { roughness: 0.55, metalness: 0.3 }),
  wood: std('#8d6b45', { roughness: 0.85 }),
  woodDark: std('#5c4630', { roughness: 0.86 }),
  leaf: std('#4a6b3f', { roughness: 0.92 }),
  stone: std('#b6b1a4', { roughness: 0.88 }),
  dark: std('#2c3236', { roughness: 0.6 }),
  glass: std('#a9c4c8', { roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.42 }),
  water: std('#5f7f83', { roughness: 0.12, metalness: 0.25 }),
  lamp: std('#f6eedb', { emissive: new Color('#ffd9a1'), emissiveIntensity: 1.4 }),
  window: std('#2b2f33', { roughness: 0.3, metalness: 0.2 }),
}

const randomFactory = (seed) => {
  let value = seed % 2147483647
  if (value <= 0) value += 2147483646
  return () => {
    value = (value * 16807) % 2147483647
    return value / 2147483647
  }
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
varying vec3 vWorld;
void main() {
  float height = clamp(vWorld.y / 900.0, 0.0, 1.0);
  gl_FragColor = vec4(mix(horizonColor, topColor, pow(height, 0.55)), 1.0);
}
`

const windowTextureCache = new Map()

function makeWindowTexture(litRatio) {
  const key = Math.round(litRatio * 100)
  const cached = windowTextureCache.get(key)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#171c22'
  context.fillRect(0, 0, 256, 256)
  let seed = 97
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let row = 0; row < 12; row += 1) {
    for (let column = 0; column < 9; column += 1) {
      const lit = random() < litRatio
      context.fillStyle = lit ? (random() > 0.35 ? '#ffd79b' : '#ffeccb') : '#242b32'
      context.fillRect(8 + column * 27, 10 + row * 20, 16, 11)
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  windowTextureCache.set(key, texture)
  return texture
}

function StarField({ opacity }) {
  const geometry = useMemo(() => {
    const positions = new Float32Array(420 * 3)
    const random = randomFactory(41)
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

/* Ring of low hills, then a hazy mountain ridge behind it. */
function hillRing({ inner, outer, seed, height, base, color, segments = 84, rings = 8 }) {
  const random = randomFactory(seed)
  const wobble = Array.from({ length: segments }, () => random())
  const positions = []
  const indices = []
  for (let ring = 0; ring <= rings; ring += 1) {
    const t = ring / rings
    const radius = inner + (outer - inner) * t ** 1.25
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2
      const ridge = 0.55 + 0.45 * Math.sin(angle * 2.4 + wobble[segment] * 6.28)
      const y = base + height * (0.35 + 0.65 * t) * ridge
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

function Tree({ position, scale = 1, variety = 0 }) {
  const { scene } = useGLTF(variety === 0 ? MODELS.broadleaf : MODELS.conifer)
  const model = useMemo(() => scene.clone(true), [scene])
  return <group position={position} scale={scale}>
    <primitive object={model} castShadow receiveShadow />
  </group>
}

function Haystack({ position, rotation = 0 }) {
  const { scene } = useGLTF(MODELS.hayBale)
  const model = useMemo(() => scene.clone(true), [scene])
  return <group position={position} rotation={[0, rotation, 0]}>
    <primitive object={model} castShadow receiveShadow />
  </group>
}

function Bench({ position, rotation = 0 }) {
  const { scene } = useGLTF(MODELS.bench)
  const model = useMemo(() => scene.clone(true), [scene])
  return <group position={position} rotation={[0, rotation, 0]}>
    <primitive object={model} castShadow receiveShadow />
  </group>
}

useGLTF.preload(MODELS.broadleaf)
useGLTF.preload(MODELS.conifer)
useGLTF.preload(MODELS.bench)
useGLTF.preload(MODELS.hayBale)

/*
 * These props are decoration, so a blocked download or a corrupt file must cost
 * us one model rather than the whole scene: each one loads behind its own
 * Suspense and error boundary.
 */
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

function Car({ position, rotation = 0, color = '#7a8288' }) {
      const paint = useMemo(() => std(color, { roughness: 0.35, metalness: 0.45 }), [color])
  return <group position={position} rotation={[0, rotation, 0]}>
    <mesh position={[0, 0.62, 0]} material={paint} castShadow>
      <boxGeometry args={[1.85, 0.72, 4.3]} />
    </mesh>
    <mesh position={[0, 1.14, -0.2]} material={MAT.glass}>
      <boxGeometry args={[1.72, 0.62, 2.3]} />
    </mesh>
    {[-1, 1].map((side) => [-1.3, 1.35].map((z) => <mesh key={`${side}-${z}`} position={[side * 0.9, 0.34, z]} rotation={[0, 0, Math.PI / 2]} material={MAT.dark}>
      <cylinderGeometry args={[0.34, 0.34, 0.26, 10]} />
    </mesh>))}
  </group>
}

function LampPost({ position, intensity }) {
  return <group position={position}>
    <mesh position={[0, 2.6, 0]} material={MAT.dark}>
      <cylinderGeometry args={[0.09, 0.13, 5.2, 8]} />
    </mesh>
    <mesh position={[0.35, 5.3, 0]} rotation={[0, 0, Math.PI / 2]} material={MAT.dark}>
      <cylinderGeometry args={[0.07, 0.07, 0.8, 6]} />
    </mesh>
    <mesh position={[0.72, 5.22, 0]} material={MAT.lamp}>
      <boxGeometry args={[0.5, 0.14, 0.3]} />
    </mesh>
    {intensity > 0 && <pointLight position={[0.72, 5.0, 0]} intensity={intensity * 9} distance={16} decay={2} color="#ffd9a1" />}
  </group>
}

/* The mall seen from the street: stone cladding, glazing, fins, roof plant. */
function MallEnvelope({ mallLength, floors, name, night }) {
  const centerZ = mallLength / 2 - 10
  const height = Math.max(1, floors.length) * 5.2
  const halfWidth = 14.2
  const signTexture = useMemo(() => {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 256
    const context = canvas.getContext('2d')
    if (!context) return null
    context.fillStyle = '#20262a'
    context.fillRect(0, 0, 1024, 256)
    context.fillStyle = '#f2ead7'
    context.font = '600 96px "Manrope", system-ui, sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(name || 'Mall', 512, 118)
    context.fillStyle = '#c9a86a'
    context.fillRect(352, 196, 320, 4)
    context.font = '500 44px "Manrope", system-ui, sans-serif'
    context.fillStyle = '#b9c0ba'
    context.fillText(`${FINIS.name.toUpperCase()} · ${FINIS.county.toUpperCase()}`, 512, 220)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.needsUpdate = true
    return texture
  }, [name])

  const fins = Math.round(mallLength / 4)
  return <group>
    {[-1, 1].map((side) => <group key={side}>
      <mesh position={[side * halfWidth, height / 2, centerZ]} material={MAT.stone} castShadow receiveShadow>
        <boxGeometry args={[0.5, height, mallLength]} />
      </mesh>
      <mesh position={[side * (halfWidth + 0.28), height * 0.62, centerZ]} material={MAT.roofMetal}>
        <boxGeometry args={[0.16, 0.5, mallLength - 1]} />
      </mesh>
      {Array.from({ length: fins }, (_, index) => <mesh key={index} position={[side * (halfWidth + 0.3), height * 0.5, -9 + index * 4]} material={MAT.roofMetal}>
        <boxGeometry args={[0.5, height * 0.64, 0.16]} />
      </mesh>)}
    </group>)}
    {/* front wings either side of the entrance */}
    {[-1, 1].map((side) => <mesh key={`front-${side}`} position={[side * 10.5, height / 2, -9.9]} material={MAT.stone} castShadow>
      <boxGeometry args={[7.6, height, 0.6]} />
    </mesh>)}
    <mesh position={[0, height + 0.35, centerZ]} material={MAT.concrete} castShadow>
      <boxGeometry args={[halfWidth * 2 + 1.4, 0.7, mallLength + 0.8]} />
    </mesh>
    {/* raised skylight ridge along the roof */}
    <mesh position={[0, height + 1.5, centerZ]} material={MAT.roofMetal}>
      <boxGeometry args={[7.6, 1.4, mallLength - 4]} />
    </mesh>
    <mesh position={[0, height + 2.25, centerZ]} material={MAT.glass}>
      <boxGeometry args={[7.0, 0.16, mallLength - 4.2]} />
    </mesh>
    {[-1, 1].map((side) => <mesh key={`plant-${side}`} position={[side * 9, height + 1.3, centerZ + mallLength * 0.22]} material={MAT.concrete}>
      <boxGeometry args={[3.4, 1.8, 4.2]} />
    </mesh>)}
    {/* illuminated sign over the entrance */}
    <group position={[0, height * 0.78, -10.35]}>
      <mesh material={MAT.dark}>
        <boxGeometry args={[13.4, 3.1, 0.3]} />
      </mesh>
      <mesh position={[0, 0, -0.18]}>
        <planeGeometry args={[13, 2.8]} />
        {signTexture
          ? <meshStandardMaterial map={signTexture} emissiveMap={signTexture} emissive={new Color('#cbbfa4')} emissiveIntensity={night ? 0.55 : 0.22} roughness={0.6} toneMapped={false} />
          : <meshStandardMaterial color="#20262a" />}
      </mesh>
    </group>
    {/* entrance canopy */}
    <mesh position={[0, 4.35, -11.6]} material={MAT.roofMetal} castShadow>
      <boxGeometry args={[14.6, 0.28, 3.2]} />
    </mesh>
    {[-1, 1].map((side) => <mesh key={`canopy-${side}`} position={[side * 5.6, 2.2, -13.1]} rotation={[0, 0, 0]} material={MAT.roofMetal}>
      <cylinderGeometry args={[0.13, 0.13, 4.4, 8]} />
    </mesh>)}
  </group>
}

const PLAZA = { width: 70, depth: 30, centerZ: -25 }

export default function MallExterior({ sky, quality = 'high', mallLength = 40, floors = [], project, showEnvelope = false }) {
  const uniforms = useMemo(() => ({
    topColor: { value: new Color(sky.skyTop) },
    horizonColor: { value: new Color(sky.skyHorizon) },
  }), [sky.skyTop, sky.skyHorizon])

  const windowTexture = useMemo(() => makeWindowTexture(sky.windowLit), [sky.windowLit])
  const lampIntensity = sky.lampIntensity

  const village = useMemo(() => {
    const random = randomFactory(19)
    const high = quality === 'high'
    const trees = []
    for (let index = 0; index < (high ? 46 : 18); index += 1) {
      const side = index % 2 === 0 ? -1 : 1
      trees.push({
        position: [side * (20 + random() * 120), 0, -58 - random() * 62],
        scale: 0.8 + random() * 0.9,
        variety: random() > 0.68 ? 1 : 0,
      })
    }
    const haystacks = Array.from({ length: high ? 7 : 3 }, (_, index) => ({
      position: [(index % 2 ? 1 : -1) * (70 + index * 12), 0, -108 - index * 9],
      rotation: random() * Math.PI,
    }))
    return { trees, haystacks }
  }, [quality])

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

    {/* the Bihor plain, then the foothills and the Apuseni ridge */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.4, -60]} receiveShadow>
      <planeGeometry args={[2600, 2600]} />
      <meshStandardMaterial color={MAT.meadow.color} roughness={1} />
    </mesh>

    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-120, -0.3, -80]} receiveShadow>
      <planeGeometry args={[120, 300]} />
      <meshStandardMaterial color={MAT.field.color} roughness={1} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[135, -0.3, -96]} receiveShadow>
      <planeGeometry args={[100, 260]} />
      <meshStandardMaterial color={MAT.ploughed.color} roughness={1} />
    </mesh>
    {hillRing({ inner: 210, outer: 760, seed: 5, base: -1, height: 46, color: MAT.hill })}
    {hillRing({ inner: 620, outer: 1180, seed: 17, base: 4, height: 105, color: MAT.mountain, segments: 68, rings: 6 })}

    {/* the Crișul Negru, west of the village */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-188, -0.12, 20]} material={MAT.water}>
      <planeGeometry args={[22, 520]} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-206, -0.18, 20]} material={MAT.pasture}>
      <planeGeometry args={[12, 520]} />
    </mesh>

    {/* plaza and the DJ 764 road through the village */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, PLAZA.centerZ]} receiveShadow>
      <planeGeometry args={[PLAZA.width, PLAZA.depth]} />
      <meshStandardMaterial color={MAT.paving.color} roughness={0.92} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, -48]} receiveShadow>
      <planeGeometry args={[420, 11]} />
      <meshStandardMaterial color={MAT.asphalt.color} roughness={0.86} />
    </mesh>
    {[-51.6, -44.4].map((z) => <mesh key={z} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.035, z]} material={MAT.kerb}>
      <planeGeometry args={[420, 2.4]} />
    </mesh>)}
    {Array.from({ length: 34 }, (_, index) => <mesh key={index} rotation={[-Math.PI / 2, 0, 0]} position={[-200 + index * 12, 0.04, -48]} material={MAT.asphaltEdge}>
      <planeGeometry args={[4.4, 0.22]} />
    </mesh>)}

    {/* entrance forecourt detail */}
    {[-1, 1].map((side) => <group key={`planter-${side}`}>
      <mesh position={[side * 8.4, 0.32, -15.5]} material={MAT.stone} castShadow>
        <boxGeometry args={[3.2, 0.64, 3.2]} />
      </mesh>
      <mesh position={[side * 8.4, 0.72, -15.5]} material={MAT.leaf}>
        <sphereGeometry args={[1.25, 10, 8]} />
      </mesh>
    </group>)}
    {[-6, -3, 3, 6].map((x) => <mesh key={`bollard-${x}`} position={[x, 0.5, -13.4]} material={MAT.dark}>
      <cylinderGeometry args={[0.12, 0.14, 1, 10]} />
    </mesh>)}
    {[-9.2, 9.2].map((x, index) => <Prop key={`bench-${x}`}><Bench position={[x, 0, -20]} rotation={index === 0 ? Math.PI / 2 : -Math.PI / 2} /></Prop>)}

    {showEnvelope && <MallEnvelope mallLength={mallLength} floors={floors} name={project?.name} night={sky.phase === 'night'} />}

    {[-12, 12].map((x) => <LampPost key={`lamp-a-${x}`} position={[x, 0, -38]} intensity={lampIntensity} />)}
    {[-46, -16, 16, 46].map((x) => <LampPost key={`lamp-b-${x}`} position={[x, 0, -54]} intensity={lampIntensity} />)}

    <FinisBuildings mallLength={mallLength} quality={quality} />
    {village.trees.map((tree, index) => <Prop key={`tree-${index}`}><Tree {...tree} /></Prop>)}
    {village.haystacks.map((stack, index) => <Prop key={`hay-${index}`}><Haystack {...stack} /></Prop>)}

    {/* fields and orchards with post-and-wire fences */}
    {quality === 'high' && Array.from({ length: 26 }, (_, index) => {
      const x = -180 + index * 14.5
      return <group key={`post-${index}`} position={[x, 0, -112 - (index % 3) * 4]}>
        <mesh position={[0, 0.6, 0]} material={MAT.wood}>
          <boxGeometry args={[0.1, 1.2, 0.1]} />
        </mesh>
      </group>
    })}

    <Car position={[-7, 0, -51.5]} rotation={0} color="#8c9298" />
    <Car position={[7.5, 0, -51.5]} rotation={0} color="#5f6a63" />
    <Car position={[-31, 0, -44.4]} rotation={Math.PI} color="#9b7b5b" />
  </group>
}
