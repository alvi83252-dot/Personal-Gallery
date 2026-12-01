import { Suspense, useEffect } from 'react'
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { Float, OrbitControls } from '@react-three/drei'
import { EquirectangularReflectionMapping, MathUtils } from 'three'
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js'

const seasonPalette = {
  spring: { sky: '#b8d2d4', light: '#fff0d6', foliage: '#69a96b', flower: '#ed8fae', accent: '#e18a9a' },
  summer: { sky: '#70b7d0', light: '#fff7dd', foliage: '#328354', flower: '#ffd85c', accent: '#16a7b3' },
  autumn: { sky: '#c99468', light: '#ffe0b0', foliage: '#c97934', flower: '#e9b64f', accent: '#db783d' },
  winter: { sky: '#a8c1d5', light: '#e6f4ff', foliage: '#759c9b', flower: '#eaf2ff', accent: '#87b6d2' },
}

function SeasonalTrees({ season, palette }) {
  return [-11, 11].map((x) => (
    <group key={x} position={[x, 0, 9.5]}>
      <mesh position={[0, 1.2, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.34, 2.4, 8]} />
        <meshStandardMaterial color="#765b43" roughness={0.78} />
      </mesh>
      {[0, 1, 2].map((index) => (
        <mesh key={index} position={[(index - 1) * 0.58, 2.6 + (index === 1 ? 0.55 : 0), 0]} castShadow>
          <sphereGeometry args={[season === 'winter' ? 1.2 : 1.35, 12, 10]} />
          <meshStandardMaterial color={palette.foliage} roughness={0.82} />
        </mesh>
      ))}
      {season !== 'winter' && [-0.62, 0.6].map((offset, index) => (
        <mesh key={offset} position={[offset, 2.25 + index * 0.24, 0.72]}>
          <sphereGeometry args={[0.2, 8, 8]} />
          <meshStandardMaterial color={season === 'summer' ? palette.flower : palette.flower} emissive={palette.flower} emissiveIntensity={0.12} />
        </mesh>
      ))}
      {season === 'winter' && <mesh position={[0, 3.32, 0]}>
        <sphereGeometry args={[0.34, 10, 8]} />
        <meshStandardMaterial color="#f4f8ff" roughness={0.92} />
      </mesh>}
    </group>
  ))
}

function PreviewArchitecture({ season, progress }) {
  const palette = seasonPalette[season] || seasonPalette.spring
  const doorOpen = MathUtils.smoothstep(progress, 0.86, 0.97)
  const entryGlow = MathUtils.smoothstep(progress, 0.9, 0.945) * (1 - MathUtils.smoothstep(progress, 0.975, 1))
  const shopColors = season === 'winter'
    ? ['#55c8c0', '#eea94a']
    : season === 'autumn'
      ? ['#e66b48', '#e9b449']
      : season === 'summer'
        ? ['#14a6b0', '#efbe3c']
        : ['#d9638c', '#43a891']

  return (
    <group>
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 7]}>
        <planeGeometry args={[80, 80]} />
        <meshStandardMaterial color={season === 'winter' ? '#dce7e7' : '#cbbd9e'} roughness={0.86} />
      </mesh>
      <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, -4]}>
        <planeGeometry args={[24, 26]} />
        <meshStandardMaterial color="#e7dfd1" roughness={0.42} metalness={0.08} />
      </mesh>
      <mesh position={[0, 4.2, -12.2]} castShadow>
        <boxGeometry args={[23, 8.4, 0.6]} />
        <meshStandardMaterial color="#dfd5c1" roughness={0.74} />
      </mesh>
      {[-11.2, 11.2].map((x) => <mesh key={x} position={[x, 4.2, -4.4]} castShadow>
        <boxGeometry args={[0.6, 8.4, 17]} />
        <meshStandardMaterial color="#e5ddcf" roughness={0.78} />
      </mesh>)}
      {[-8.35, 8.35].map((x) => <mesh key={x} position={[x, 3.8, 6.4]} castShadow>
        <boxGeometry args={[6.3, 7.6, 0.65]} />
        <meshStandardMaterial color="#e9e2d4" roughness={0.55} />
      </mesh>)}
      <mesh position={[0, 7.65, 6.4]} castShadow>
        <boxGeometry args={[10.4, 1.25, 0.7]} />
        <meshStandardMaterial color="#eee6d4" roughness={0.6} />
      </mesh>
      {[-5.25, 5.25].map((x) => <mesh key={x} position={[x, 3.6, 6.72]}>
        <planeGeometry args={[5.8, 5.7]} />
        <meshPhysicalMaterial color={season === 'winter' ? '#c5e1f3' : '#b4d7d9'} transparent opacity={0.47} metalness={0.22} roughness={0.13} />
      </mesh>)}
      {[-2.25, 2.25].map((x) => <mesh key={x} position={[x, 3.45, 6.82]} castShadow>
        <boxGeometry args={[0.24, 6.8, 0.32]} />
        <meshStandardMaterial color="#c5a36f" metalness={0.48} roughness={0.3} />
      </mesh>)}
      <mesh position={[0, 6.88, 7.05]} castShadow>
        <boxGeometry args={[10.2, 0.24, 2.15]} />
        <meshStandardMaterial color="#24363b" metalness={0.22} roughness={0.35} />
      </mesh>
      <mesh position={[0, 6.72, 8.13]}>
        <boxGeometry args={[9.6, 0.11, 0.06]} />
        <meshStandardMaterial color={palette.accent} emissive={palette.accent} emissiveIntensity={0.32} />
      </mesh>
      <mesh position={[0, 2.1, 6.76]}>
        <boxGeometry args={[4.45, 4.2, 0.1]} />
        <meshPhysicalMaterial color="#d7eff2" transparent opacity={0.28} metalness={0.2} roughness={0.1} />
      </mesh>
      {[-1, 1].map((side) => <mesh key={side} position={[side * (0.95 + doorOpen * 0.82), 2.08, 6.86]}>
        <boxGeometry args={[1.8, 4, 0.07]} />
        <meshPhysicalMaterial color="#cbe7ea" transparent opacity={0.42} metalness={0.16} roughness={0.08} />
      </mesh>)}
      <mesh position={[0, 3.95, 6.92]}>
        <boxGeometry args={[3.5, 0.06, 0.055]} />
        <meshStandardMaterial color={palette.accent} emissive={palette.accent} emissiveIntensity={0.38} />
      </mesh>
      <mesh position={[0, 3.15, 6.7]} visible={entryGlow > 0.01}>
        <planeGeometry args={[2.8, 4.5]} />
        <meshBasicMaterial color="#fff4d8" transparent opacity={entryGlow * 0.48} toneMapped={false} />
      </mesh>
      <pointLight position={[0, 3.2, 6.2]} color="#fff0cf" intensity={entryGlow * 8} distance={13} />
      {[-5.3, 5.3].map((x, index) => (
        <group key={x} position={[x, 0, -1.5]}>
          <mesh position={[0, 3.4, -0.4]} castShadow>
            <boxGeometry args={[5.3, 6.8, 8.5]} />
            <meshStandardMaterial color={index === 0 ? '#f0e2d6' : '#d8e7e3'} roughness={0.76} />
          </mesh>
          <mesh position={[0, 5.15, 3.92]}>
            <boxGeometry args={[4.55, 0.82, 0.16]} />
            <meshStandardMaterial color="#1e3034" roughness={0.42} />
          </mesh>
          <mesh position={[0, 4.72, 4.02]}>
            <boxGeometry args={[4.15, 0.12, 0.08]} />
            <meshStandardMaterial color={shopColors[index]} emissive={shopColors[index]} emissiveIntensity={0.22} />
          </mesh>
          {[-2.3, -0.8, 0.8, 2.3].map((z, shelfIndex) => (
            <group key={z} position={[0, 0, z]}>
              <mesh position={[0, 1.08, 0.75]} castShadow>
                <boxGeometry args={[2.8, 2.05, 0.34]} />
                <meshStandardMaterial color={shelfIndex % 2 ? '#f0bc58' : '#56a89c'} roughness={0.58} />
              </mesh>
              {[0.45, 0.9, 1.35, 1.8].map((y) => <mesh key={y} position={[0, y, 0.95]}>
                <boxGeometry args={[2.9, 0.055, 0.42]} />
                <meshStandardMaterial color="#fff0d7" roughness={0.45} />
              </mesh>)}
            </group>
          ))}
        </group>
      ))}
      {[-1, 1].map((side) => <mesh key={side} position={[side * 2.9, 2.4, -3.2]} castShadow>
        <cylinderGeometry args={[0.13, 0.18, 4.8, 10]} />
        <meshStandardMaterial color="#d2b988" metalness={0.34} roughness={0.34} />
      </mesh>)}
      <mesh position={[0, 5.2, -2.7]}>
        <torusGeometry args={[2.1, 0.07, 10, 64]} />
        <meshStandardMaterial color={palette.accent} metalness={0.55} roughness={0.3} emissive={palette.accent} emissiveIntensity={0.14} />
      </mesh>
      <Float speed={season === 'winter' ? 0.5 : 1.1} rotationIntensity={0.03} floatIntensity={0.08}>
        <mesh position={[0, 4.9, -2.7]}>
          <torusGeometry args={[1.35, 0.025, 8, 64]} />
          <meshStandardMaterial color="#f9d77f" metalness={0.65} roughness={0.25} emissive="#f6c95d" emissiveIntensity={0.25} />
        </mesh>
      </Float>
      <SeasonalTrees season={season} palette={palette} />
    </group>
  )
}

const panoramaFiles = {
  spring: '/environments/flower_hillside_2k.hdr',
  summer: '/environments/flower_hillside_2k.hdr',
  autumn: '/environments/autumn_park_2k.hdr',
  winter: '/environments/snowy_park_01_2k.hdr',
  approach: '/environments/autumn_park_2k.hdr',
  interior: '/environments/royal_esplanade_2k.hdr',
}

function PhotoPanorama({ season, time, progress, reducedMotion }) {
  const { camera, scene, invalidate } = useThree()
  const inside = progress >= 0.955
  const panorama = inside ? 'interior' : progress >= 0.9 ? 'approach' : season
  const texture = useLoader(RGBELoader, panoramaFiles[panorama] || panoramaFiles.spring)
  const intensity = inside ? 1.15 : time === 'night' ? 0.46 : time === 'blue-hour' ? 0.62 : time === 'sunrise' || time === 'sunset' ? 0.86 : 1

  useEffect(() => {
    const previousBackground = scene.background
    const previousIntensity = scene.backgroundIntensity
    texture.mapping = EquirectangularReflectionMapping
    scene.background = texture
    scene.backgroundIntensity = intensity

    return () => {
      if (scene.background === texture) scene.background = previousBackground
      scene.backgroundIntensity = previousIntensity
    }
  }, [intensity, scene, texture])

  /* The intro only needs a new frame when the scroll moves the camera. In demand
   * mode this stops the full-screen canvas from rendering while nothing changes. */
  useEffect(() => { invalidate() }, [invalidate, panorama, progress, reducedMotion, texture])

  useFrame(() => {
    if (reducedMotion) return
    const amount = MathUtils.clamp(progress, 0, 1)
    const approachOffset = progress >= 0.9 && progress < 0.955 ? Math.PI : 0
    camera.rotation.order = 'YXZ'
    camera.rotation.set(
      Math.sin(amount * Math.PI) * 0.035,
      -0.2 + amount * Math.PI * 2 + approachOffset,
      0,
    )
    const fov = MathUtils.lerp(72, 59, MathUtils.smoothstep(amount, 0.76, 1))
    /* Rebuilding the projection matrix every frame is wasted work on a phone. */
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
  })

  return null
}

export default function MallPreview({ className = '', cinematic = false, reducedMotion = false, paused = false, season = 'spring', time = 'day', progress = 0 }) {
  const palette = seasonPalette[season] || seasonPalette.spring

  if (cinematic) {
    return (
      <div className={`mall-preview ${className}`}>
        <Canvas
          camera={{ position: [0, 0, 0], fov: 72 }}
          dpr={[0.9, 1.35]}
          frameloop="demand"
          gl={{ antialias: false, powerPreference: 'high-performance' }}
        >
          <color attach="background" args={['#26332c']} />
          <Suspense fallback={null}>
            <PhotoPanorama season={season} time={time} progress={progress} reducedMotion={reducedMotion} />
          </Suspense>
        </Canvas>
      </div>
    )
  }

  return (
    <div className={`mall-preview ${className}`}>
      {/* `frameloop` stops the turntable the moment the page scrolls away,
          without tearing down the WebGL context. */}
      <Canvas camera={{ position: [15, 10, 26], fov: 34 }} dpr={[0.8, 1.2]} shadows frameloop={paused ? 'never' : 'always'} gl={{ powerPreference: 'high-performance' }}>
        <color attach="background" args={[palette.sky]} />
        <fog attach="fog" args={[palette.sky, 36, 100]} />
        <ambientLight intensity={1.15} color={palette.light} />
        <directionalLight position={[5, 16, 11]} intensity={2.2} castShadow color={palette.light} />
        <PreviewArchitecture season={season} progress={progress} />
        {/* A showcase turntable, not an interactive view: the game page only needs the
            mall to turn slowly behind the title. */}
        <OrbitControls enablePan={false} enableRotate={false} enableZoom={false} minDistance={10} maxDistance={21} minPolarAngle={0.55} maxPolarAngle={1.22} autoRotate={!reducedMotion} autoRotateSpeed={0.28} />
      </Canvas>
    </div>
  )
}
