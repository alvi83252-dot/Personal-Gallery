import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Color, MeshBasicMaterial, Vector3 } from 'three'
import { getNeonMaterial } from './neon.jsx'

/* ---------------------------------------------------------------------------
 * A realistic automatic sliding-door bank.
 *
 * Two glazed aluminium leaves run on offset tracks behind the fixed glazing,
 * with rubber gaskets, a brushed kick plate, a pull handle, a floor guide, a
 * sweep brush, a recessed head track, a motion sensor and an open/closed status
 * LED. The leaves part automatically as the camera walks up and close again
 * once it moves away, the same way shop and mall entrances behave in life.
 *
 * Local space: the opening spans X, the wall is the X-Y plane and the doors
 * face +Z. Rotate the parent group to place the bank in a facade.
 * ------------------------------------------------------------------------- */

function DoorLeaf({
  width,
  height,
  offsetZ,
  handleSide,
  glassMaterial,
  frameMaterial,
  metalMaterial,
  darkMaterial,
  edgeMaterial,
  frostedMaterial,
}) {
  const stile = 0.055
  const glassWidth = width - stile * 2 - 0.03
  const glassHeight = height - 0.2
  const handleX = handleSide * (width / 2 - 0.1)
  return <group position={[0, 0, offsetZ]}>
    {/* glazing with a dark gasket all round */}
    <mesh position={[0, height / 2 + 0.02, 0]} material={glassMaterial}>
      <boxGeometry args={[glassWidth, glassHeight, 0.024]} />
    </mesh>
    {[
      { position: [0, height - 0.2, 0.012], size: [glassWidth + 0.03, 0.025, 0.02] },
      { position: [0, 0.205, 0.012], size: [glassWidth + 0.03, 0.025, 0.02] },
      { position: [glassWidth / 2 + 0.005, height / 2 + 0.01, 0.012], size: [0.025, glassHeight, 0.02] },
      { position: [-glassWidth / 2 - 0.005, height / 2 + 0.01, 0.012], size: [0.025, glassHeight, 0.02] },
    ].map((gasket, index) => <mesh key={index} position={gasket.position} material={edgeMaterial}>
      <boxGeometry args={gasket.size} />
    </mesh>)}

    {/* aluminium top and bottom rails and full-height stiles */}
    <mesh position={[0, height - 0.05, 0]} material={frameMaterial}>
      <boxGeometry args={[width, 0.1, 0.062]} />
    </mesh>
    <mesh position={[0, 0.12, 0]} material={frameMaterial}>
      <boxGeometry args={[width, 0.24, 0.062]} />
    </mesh>
    {[-1, 1].map((side) => <mesh key={side} position={[side * (width / 2 - stile / 2), height / 2, 0]} material={frameMaterial}>
      <boxGeometry args={[stile, height, 0.062]} />
    </mesh>)}

    {/* bottom sweep brush and brushed kick plate */}
    <mesh position={[0, 0.012, 0]} material={darkMaterial}>
      <boxGeometry args={[width - 0.02, 0.028, 0.058]} />
    </mesh>
    <mesh position={[0, 0.29, 0.033]} material={metalMaterial}>
      <boxGeometry args={[width - 0.14, 0.26, 0.008]} />
    </mesh>

    {/* frosted safety band with the door edge line */}
    {frostedMaterial && <mesh position={[0, height * 0.62, 0.015]} material={frostedMaterial}>
      <boxGeometry args={[glassWidth - 0.04, 0.055, 0.006]} />
    </mesh>}

    {/* pull handle on the leading edge */}
    <mesh position={[handleX, 1.12, 0.075]} material={metalMaterial}>
      <cylinderGeometry args={[0.017, 0.017, 0.92, 10]} />
    </mesh>
    {[-0.36, 0.36].map((offset) => <mesh key={offset} position={[handleX, 1.12 + offset, 0.046]} rotation={[Math.PI / 2, 0, 0]} material={metalMaterial}>
      <cylinderGeometry args={[0.012, 0.012, 0.07, 8]} />
    </mesh>)}
  </group>
}

export default function SlidingDoors({
  width = 2.4,
  height = 2.5,
  openDistance = 5.4,
  glassMaterial,
  frameMaterial,
  metalMaterial,
  darkMaterial,
  edgeMaterial = null,
  frostedMaterial = null,
  accent = '#22e7ff',
  neon = 0,
  jambs = true,
  threshold = true,
  sensor = true,
}) {
  const { camera } = useThree()
  const group = useRef(null)
  const leftLeaf = useRef(null)
  const rightLeaf = useRef(null)
  const opening = useRef(0)
  const worldPosition = useMemo(() => new Vector3(), [])
  const led = useMemo(() => new MeshBasicMaterial({ color: new Color('#ff4038'), toneMapped: false }), [])
  const leafWidth = width / 2 + 0.03
  const travel = leafWidth * 0.94
  const neonMaterial = useMemo(() => getNeonMaterial(accent, neon), [accent, neon])

  useFrame((_, delta) => {
    const node = group.current
    if (!node) return
    node.getWorldPosition(worldPosition)
    const distance = Math.hypot(camera.position.x - worldPosition.x, camera.position.z - worldPosition.z)
    const target = distance < openDistance ? 1 : 0
    const speed = target > opening.current ? 4.6 : 2.4
    opening.current += (target - opening.current) * Math.min(1, delta * speed)
    if (opening.current < 0.002) opening.current = 0
    if (leftLeaf.current) leftLeaf.current.position.x = -leafWidth / 2 - opening.current * travel
    if (rightLeaf.current) rightLeaf.current.position.x = leafWidth / 2 + opening.current * travel
    led.color.set(opening.current > 0.55 ? '#3dff8b' : '#ff4038')
  })

  return <group ref={group}>
    {/* recessed head track, motor housing and end caps */}
    <mesh position={[0, height + 0.09, 0]} material={darkMaterial}>
      <boxGeometry args={[width + 0.24, 0.16, 0.18]} />
    </mesh>
    <mesh position={[0, height + 0.18, 0]} material={frameMaterial}>
      <boxGeometry args={[width + 0.38, 0.06, 0.24]} />
    </mesh>
    <mesh position={[0, height + 0.085, 0.1]} material={neonMaterial}>
      <boxGeometry args={[width + 0.16, 0.022, 0.022]} />
    </mesh>

    {/* side jambs and threshold */}
    {jambs && [-1, 1].map((side) => <group key={`jamb-${side}`} position={[side * (width / 2 + 0.07), 0, 0]}>
      <mesh position={[0, height / 2 + 0.08, 0]} material={frameMaterial}>
        <boxGeometry args={[0.14, height + 0.18, 0.2]} />
      </mesh>
      <mesh position={[0, height / 2 + 0.08, 0.075]} material={metalMaterial}>
        <boxGeometry args={[0.04, height + 0.1, 0.06]} />
      </mesh>
    </group>)}
    {threshold && <mesh position={[0, 0.012, 0]} material={metalMaterial}>
      <boxGeometry args={[width + 0.28, 0.024, 0.22]} />
    </mesh>}
    <mesh position={[0, 0.028, 0]} material={darkMaterial}>
      <boxGeometry args={[width, 0.012, 0.1]} />
    </mesh>

    {/* motion sensor and open/closed status LED */}
    {sensor && <group position={[0, height + 0.045, 0.11]}>
      <mesh material={darkMaterial}>
        <boxGeometry args={[0.78, 0.08, 0.05]} />
      </mesh>
      {[-0.16, 0.16].map((x) => <mesh key={x} position={[x, 0, 0.028]} rotation={[Math.PI / 2, 0, 0]} material={metalMaterial}>
        <cylinderGeometry args={[0.018, 0.018, 0.012, 10]} />
      </mesh>)}
      <mesh position={[0.32, 0, 0.03]} material={led}>
        <boxGeometry args={[0.06, 0.022, 0.012]} />
      </mesh>
    </group>}

    <group ref={leftLeaf}>
      <DoorLeaf
        width={leafWidth}
        height={height}
        offsetZ={0.032}
        handleSide={1}
        glassMaterial={glassMaterial}
        frameMaterial={frameMaterial}
        metalMaterial={metalMaterial}
        darkMaterial={darkMaterial}
        edgeMaterial={edgeMaterial || darkMaterial}
        frostedMaterial={frostedMaterial}
      />
    </group>
    <group ref={rightLeaf}>
      <DoorLeaf
        width={leafWidth}
        height={height}
        offsetZ={-0.032}
        handleSide={-1}
        glassMaterial={glassMaterial}
        frameMaterial={frameMaterial}
        metalMaterial={metalMaterial}
        darkMaterial={darkMaterial}
        edgeMaterial={edgeMaterial || darkMaterial}
        frostedMaterial={frostedMaterial}
      />
    </group>
  </group>
}
