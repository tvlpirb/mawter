import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import {
  ContactShadows,
  Edges,
  Html,
  OrbitControls,
  RoundedBox,
} from '@react-three/drei'
import {
  Box3,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
  type Material,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

import {
  SCHEDULE_STATUS_LABEL,
  type DiagramPoint,
} from '../vehicle-diagram'
import {
  serviceMapModelFor,
  type AnchorNode,
  type ServiceMapModel,
  type ServiceMapModelId,
} from '../service-map-models'

type Props = {
  points: DiagramPoint[]
  selectedId: string | null
  onSelect: (id: string) => void
  modelId: ServiceMapModelId
}

function cssColor(name: string, fallback: string): string {
  if (typeof window === 'undefined') {
    return fallback
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim()
  return value || fallback
}

type OrbitApi = {
  target?: { set: (x: number, y: number, z: number) => void }
  update?: () => void
}

/** Pull the camera back on narrow portrait canvases so the model fits. */
function CameraFit({
  targetY,
  distanceScale,
}: {
  targetY: number
  distanceScale: number
}) {
  const camera = useThree((state) => state.camera)
  const width = useThree((state) => state.size.width)
  const height = useThree((state) => state.size.height)
  const controls = useThree((state) => state.controls) as unknown as
    | OrbitApi
    | null

  useEffect(() => {
    const aspect = width / Math.max(1, height)
    const base = aspect < 1 ? 10.8 : aspect < 1.4 ? 7.8 : 5.3
    const distance = base * distanceScale
    camera.position.set(0.72 * distance, 0.20 * distance, 0.62 * distance)
    camera.lookAt(0, targetY, 0)
    controls?.target?.set(0, targetY, 0)
    controls?.update?.()
  }, [camera, width, height, controls, targetY, distanceScale])

  return null
}

function TouchAction({ interactive }: { interactive: boolean }) {
  const { gl } = useThree()
  useEffect(() => {
    // The canvas is imperative DOM owned by three.js; this is the supported
    // way to let the page scroll until the user opts into exploring.
    // oxlint-disable-next-line react/immutability
    gl.domElement.style.touchAction = interactive ? 'none' : 'pan-y'
  }, [gl, interactive])
  return null
}

function canHover(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
  )
}

const BODY = '#5f6b76'
const BODY_DARK = '#414b55'
const GLASS = '#111a22'
const TIRE = '#0b0d0f'
const RIM = '#b4bcc5'
const BUMPER = '#2c333a'

// Labels fan out from their exact anchor so no point can hide another.
const PIN_OFFSETS: Array<[number, number]> = [
  [-20, -18],
  [10, -28],
  [10, -26],
  [-28, -12],
  [24, -24],
  [-24, -24],
  [20, 16],
  [-22, 18],
  [0, 24],
  [-10, -30],
]


const BODY_GROUPS = new Set(['Body', 'Wheels', 'Interior'])

function lc200Group(object: Object3D): string | null {
  let current: Object3D | null = object.parent
  while (current) {
    if (BODY_GROUPS.has(current.name)) {
      return current.name
    }
    current = current.parent
  }
  return null
}

function hasGlass(object: Mesh): boolean {
  const materialName = Array.isArray(object.material)
    ? object.material.map((material) => material.name).join(' ')
    : (object.material?.name ?? '')
  return /glass/i.test(materialName) || /glass/i.test(object.name)
}

function civicTopLevel(object: Object3D): string | null {
  let current: Object3D | null = object
  while (current?.parent) {
    if (current.parent.name === 'GLTF_SceneRootNode') {
      return current.name
    }
    current = current.parent
  }
  return null
}

function useLicensedModel(config: ServiceMapModel): Group | null {
  const [loaded, setLoaded] = useState<{ url: string; scene: Group } | null>(
    null,
  )
  useEffect(() => {
    let active = true
    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    loader.load(
      config.url,
      (gltf) => {
        if (!active) {
          return
        }
        gltf.scene.rotation.set(0, config.rotationY, 0)
        gltf.scene.scale.setScalar(config.scale)
        gltf.scene.position.set(...config.position)
        gltf.scene.updateMatrixWorld(true)
        setLoaded({ url: config.url, scene: gltf.scene })
      },
      undefined,
      () => {
        // The procedural SUV stays as the fallback.
      },
    )
    return () => {
      active = false
    }
  }, [config])
  return loaded?.url === config.url ? loaded.scene : null
}

function findAnchor(model: Group, spec: AnchorNode): [number, number, number] | null {
  let target: Object3D | null = null
  model.traverse((object) => {
    if (!target && object.name.startsWith(spec.name)) {
      target = object
    }
  })
  if (!target) {
    return null
  }
  model.updateMatrixWorld(true)
  const box = new Box3().setFromObject(target)
  const center = box.getCenter(new Vector3())
  const offset = spec.offset ?? [0, 0, 0]
  return [center.x + offset[0], center.y + offset[1], center.z + offset[2]]
}

function Wheel({
  x,
  z,
  skeleton,
}: {
  x: number
  z: number
  skeleton: boolean
}) {
  return (
    <group position={[x, 0.47, z]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh castShadow={!skeleton}>
        <cylinderGeometry args={[0.46, 0.46, 0.3, 28]} />
        <meshStandardMaterial
          color={TIRE}
          roughness={0.92}
          metalness={0.05}
          transparent={skeleton}
          opacity={skeleton ? 0.3 : 1}
          depthWrite={!skeleton}
        />
        <Edges color="#93a1ac" threshold={30} />
      </mesh>
      <mesh position={[0, 0.16, 0]}>
        <cylinderGeometry args={[0.25, 0.25, 0.04, 20]} />
        <meshStandardMaterial
          color={RIM}
          roughness={0.35}
          metalness={0.7}
          transparent={skeleton}
          opacity={skeleton ? 0.4 : 1}
          depthWrite={!skeleton}
        />
        <Edges color="#c2ccd4" threshold={30} />
      </mesh>
    </group>
  )
}

function Mechanicals() {
  return (
    <group position={[0, 0, 0]}>
      {/* Engine-bay internals, visible in cutaway */}
      <RoundedBox
        args={[0.95, 0.5, 1.05]}
        radius={0.05}
        smoothness={2}
        position={[1.42, 0.88, 0]}
      >
        <meshStandardMaterial color="#7d8d99" roughness={0.38} metalness={0.55} />
        <Edges color="#b7c9d5" threshold={30} />
      </RoundedBox>
      <RoundedBox
        args={[0.72, 0.14, 0.84]}
        radius={0.03}
        smoothness={2}
        position={[1.42, 1.16, 0]}
      >
        <meshStandardMaterial color="#35424c" roughness={0.45} metalness={0.5} />
        <Edges color="#8fa3b1" threshold={30} />
      </RoundedBox>
      {[-0.32, -0.11, 0.11, 0.32].map((z) => (
        <mesh key={`engine-cap-${z}`} position={[1.42, 1.22, z]}>
          <cylinderGeometry args={[0.055, 0.055, 0.06, 12]} />
          <meshStandardMaterial color="#26323b" roughness={0.4} metalness={0.5} />
        </mesh>
      ))}
      <mesh position={[0.86, 1.12, 0.24]}>
        <boxGeometry args={[0.55, 0.22, 0.5]} />
        <meshStandardMaterial color="#4e6577" roughness={0.55} />
        <Edges color="#8799a8" threshold={30} />
      </mesh>
      <mesh position={[0.48, 1.1, 0.55]}>
        <boxGeometry args={[0.34, 0.26, 0.3]} />
        <meshStandardMaterial color="#98382f" roughness={0.5} />
        <Edges color="#8799a8" threshold={30} />
      </mesh>
      <mesh position={[1.68, 1.0, 0.34]}>
        <boxGeometry args={[0.3, 0.3, 0.24]} />
        <meshStandardMaterial color="#c08a45" roughness={0.45} />
        <Edges color="#b08a5d" threshold={30} />
      </mesh>
      <mesh position={[1.36, 0.58, 0.24]}>
        <boxGeometry args={[0.55, 0.2, 0.5]} />
        <meshStandardMaterial color="#637281" roughness={0.55} />
        <Edges color="#8799a8" threshold={30} />
      </mesh>
      <mesh
        position={[-0.38, 0.52, 0.82]}
        rotation={[0, 0, Math.PI / 2]}
      >
        <cylinderGeometry args={[0.09, 0.09, 0.3, 14]} />
        <meshStandardMaterial color="#8a6a3f" roughness={0.5} metalness={0.3} />
      </mesh>

      {/* Brakes, suspension and oil filter */}
      {[
        [1.55, 1.0],
        [-1.30, 1.0],
        [1.55, -1.0],
        [-1.30, -1.0],
      ].map(([x, z]) => (
        <mesh
          key={`disc-${x}-${z}`}
          position={[x!, 0.43, z!]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <cylinderGeometry args={[0.26, 0.26, 0.05, 20]} />
          <meshStandardMaterial color="#8c98a2" roughness={0.45} metalness={0.7} />
        </mesh>
      ))}
      {[1.55, -1.30].map((x) => (
        <mesh
          key={`shock-${x}`}
          position={[x, 0.5, 0.82]}
          rotation={[0.12, 0, x > 0 ? -0.18 : 0.18]}
        >
          <cylinderGeometry args={[0.06, 0.06, 0.52, 10]} />
          <meshStandardMaterial color="#c6a15b" roughness={0.5} metalness={0.4} />
        </mesh>
      ))}
      <mesh position={[1.24, 0.68, 0.56]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.12, 0.12, 0.22, 14]} />
        <meshStandardMaterial color="#2f3c46" roughness={0.5} metalness={0.5} />
      </mesh>

      {/* Underbody parts */}
      <mesh position={[0.25, 0.48, 0]}>
        <boxGeometry args={[1.05, 0.26, 0.48]} />
        <meshStandardMaterial color="#8596a3" roughness={0.4} metalness={0.55} />
        <Edges color="#93a3b0" threshold={30} />
      </mesh>
      <mesh position={[-0.55, 0.5, 0]}>
        <boxGeometry args={[0.82, 0.3, 1.0]} />
        <meshStandardMaterial color={BODY_DARK} roughness={0.7} />
        <Edges color="#8799a8" threshold={30} />
      </mesh>
      <mesh position={[-1.30, 0.44, 0]}>
        <sphereGeometry args={[0.23, 16, 12]} />
        <meshStandardMaterial color="#8596a3" roughness={0.4} metalness={0.55} />
        <Edges color="#93a3b0" threshold={30} />
      </mesh>
      {[-1.30, 1.55].map((x) => (
        <mesh key={`axle-${x}`} position={[x, 0.43, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 1.75, 12]} />
          <meshStandardMaterial color="#7f8c97" roughness={0.55} metalness={0.55} />
        </mesh>
      ))}

    </group>
  )
}

function Suv({ accent, skeleton }: { accent: string; skeleton: boolean }) {
  return (
    <group position={[0, 0, 0]}>
      {/* Lower body */}
      <RoundedBox
        args={[4.5, 0.74, 1.86]}
        radius={0.1}
        smoothness={3}
        position={[0, 0.9, 0]}
        castShadow={!skeleton}
        receiveShadow
      >
        <meshStandardMaterial
          color={BODY}
          roughness={0.52}
          metalness={0.22}
          transparent={skeleton}
          opacity={skeleton ? 0.12 : 1}
          depthWrite={!skeleton}
        />
        <Edges
          color={skeleton ? '#5b7a91' : '#76818c'}
          threshold={25}
        />
      </RoundedBox>

      {/* Cabin glass */}
      <RoundedBox
        args={[2.72, 0.68, 1.72]}
        radius={0.08}
        smoothness={3}
        position={[-0.18, 1.53, 0]}
        castShadow
      >
        <meshStandardMaterial
          color={GLASS}
          roughness={0.12}
          metalness={0.75}
          transparent={skeleton}
          opacity={skeleton ? 0.18 : 1}
          depthWrite={!skeleton}
        />
        <Edges
          color={skeleton ? '#4f6c80' : '#5b6670'}
          threshold={30}
        />
      </RoundedBox>

      {/* Roof */}
      <RoundedBox
        args={[2.86, 0.12, 1.84]}
        radius={0.05}
        smoothness={2}
        position={[-0.18, 1.92, 0]}
        castShadow={!skeleton}
      >
        <meshStandardMaterial
          color={BODY_DARK}
          roughness={0.58}
          metalness={0.18}
          transparent={skeleton}
          opacity={skeleton ? 0.12 : 1}
          depthWrite={!skeleton}
        />
        <Edges color={skeleton ? '#5b7a91' : '#5b6670'} threshold={25} />
      </RoundedBox>

      {/* Hood */}
      <RoundedBox
        args={[1.32, 0.2, 1.78]}
        radius={0.05}
        smoothness={2}
        position={[1.55, 1.24, 0]}
        castShadow={!skeleton}
      >
        <meshStandardMaterial
          color={BODY}
          roughness={0.5}
          metalness={0.22}
          transparent={skeleton}
          opacity={skeleton ? 0.12 : 1}
          depthWrite={!skeleton}
        />
        <Edges color={skeleton ? '#5b7a91' : '#76818c'} threshold={25} />
      </RoundedBox>

      {/* Pillars */}
      {[0.9, -0.25, -1.25].map((x) => (
        <group key={x}>
          <mesh position={[x, 1.53, 0.88]}>
            <boxGeometry args={[0.09, 0.64, 0.05]} />
            <meshStandardMaterial
              color={BODY_DARK}
              roughness={0.5}
              transparent={skeleton}
              opacity={skeleton ? 0.14 : 1}
              depthWrite={!skeleton}
            />
            <Edges color={skeleton ? '#5b7a91' : '#5b6670'} threshold={25} />
          </mesh>
          <mesh position={[x, 1.53, -0.88]}>
            <boxGeometry args={[0.09, 0.64, 0.05]} />
            <meshStandardMaterial
              color={BODY_DARK}
              roughness={0.5}
              transparent={skeleton}
              opacity={skeleton ? 0.14 : 1}
              depthWrite={!skeleton}
            />
            <Edges color={skeleton ? '#5b7a91' : '#5b6670'} threshold={25} />
          </mesh>
        </group>
      ))}

      {/* Bumpers, grille and lights */}
      <mesh position={[2.3, 0.7, 0]} castShadow={!skeleton}>
        <boxGeometry args={[0.18, 0.38, 1.94]} />
        <meshStandardMaterial
          color={BUMPER}
          roughness={0.7}
          transparent={skeleton}
          opacity={skeleton ? 0.3 : 1}
          depthWrite={!skeleton}
        />
        <Edges color={skeleton ? '#5b7a91' : '#3b444d'} threshold={25} />
      </mesh>
      <mesh position={[-2.3, 0.7, 0]} castShadow={!skeleton}>
        <boxGeometry args={[0.18, 0.38, 1.94]} />
        <meshStandardMaterial
          color={BUMPER}
          roughness={0.7}
          transparent={skeleton}
          opacity={skeleton ? 0.3 : 1}
          depthWrite={!skeleton}
        />
        <Edges color={skeleton ? '#5b7a91' : '#3b444d'} threshold={25} />
      </mesh>
      <mesh position={[2.36, 1.06, 0]}>
        <boxGeometry args={[0.06, 0.28, 0.9]} />
        <meshStandardMaterial color="#12171c" roughness={0.4} />
      </mesh>
      {[0.62, -0.62].map((z) => (
        <mesh key={`head-${z}`} position={[2.36, 1.12, z]}>
          <boxGeometry args={[0.05, 0.16, 0.3]} />
          <meshStandardMaterial
            color="#fff1d6"
            emissive="#ffd9a0"
            emissiveIntensity={0.8}
          />
        </mesh>
      ))}
      {[0.68, -0.68].map((z) => (
        <mesh key={`tail-${z}`} position={[-2.36, 1.12, z]}>
          <boxGeometry args={[0.05, 0.16, 0.28]} />
          <meshStandardMaterial
            color="#ff5c4d"
            emissive="#ff3b2a"
            emissiveIntensity={0.8}
          />
        </mesh>
      ))}

      {/* Roof rack */}
      {[0.62, -0.62].map((z) => (
        <mesh key={`rail-${z}`} position={[-0.18, 2.07, z]}>
          <boxGeometry args={[2.35, 0.06, 0.06]} />
          <meshStandardMaterial color={accent} roughness={0.4} metalness={0.5} />
        </mesh>
      ))}
      {[0.75, 0.15, -0.45, -1.05].map((x) => (
        <mesh key={`cross-${x}`} position={[x, 2.07, 0]}>
          <boxGeometry args={[0.06, 0.05, 1.28]} />
          <meshStandardMaterial color={accent} roughness={0.4} metalness={0.5} />
        </mesh>
      ))}

      {/* Rear spare */}
      <group position={[-2.44, 1.0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <mesh castShadow={!skeleton}>
          <cylinderGeometry args={[0.42, 0.42, 0.2, 24]} />
          <meshStandardMaterial
            color={TIRE}
            roughness={0.9}
            transparent={skeleton}
            opacity={skeleton ? 0.34 : 1}
            depthWrite={!skeleton}
          />
          <Edges color="#93a1ac" threshold={30} />
        </mesh>
        <mesh position={[0, 0.11, 0]}>
          <cylinderGeometry args={[0.22, 0.22, 0.03, 18]} />
          <meshStandardMaterial
            color={RIM}
            metalness={0.7}
            roughness={0.35}
            transparent={skeleton}
            opacity={skeleton ? 0.4 : 1}
            depthWrite={!skeleton}
          />
        </mesh>
      </group>

      <Mechanicals />

      <Wheel x={1.55} z={0.92} skeleton={skeleton} />
      <Wheel x={1.55} z={-0.92} skeleton={skeleton} />
      <Wheel x={-1.30} z={0.92} skeleton={skeleton} />
      <Wheel x={-1.30} z={-0.92} skeleton={skeleton} />
    </group>
  )
}

/**
 * 3D service map. Uses the licensed LC200 exterior with the app's mechanical
 * components inside; the procedural body is only a loading/error fallback.
 * Rendered only when WebGL is available; the flat map remains the fallback.
 */
export default function VehicleScene({
  points,
  selectedId,
  onSelect,
  modelId,
}: Props) {
  const [interactive, setInteractive] = useState(canHover)
  const [skeleton, setSkeleton] = useState(true)
  const [sceneKey, setSceneKey] = useState(0)
  const accent = cssColor('--accent', '#ff7a1a')
  const background = cssColor('--surface', '#161a1e')
  const platform = cssColor('--code-bg', '#101820')
  const mapModel = serviceMapModelFor(modelId)
  const model = useLicensedModel(mapModel)

  const anchors = useMemo(() => {
    const found = new Map<string, [number, number, number]>()
    if (!model || !mapModel.anchorNodes) {
      return found
    }
    for (const [serviceType, spec] of Object.entries(mapModel.anchorNodes)) {
      if (!spec) {
        continue
      }
      const position = findAnchor(model, spec)
      if (position) {
        found.set(serviceType, position)
      }
    }
    return found
  }, [model, mapModel])

  const ghostMaterials = useMemo(
    () => ({
      shell: new MeshStandardMaterial({
        color: '#a9bdcc',
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        roughness: 0.6,
        metalness: 0.1,
      }),
      glass: new MeshStandardMaterial({
        color: '#7b9bb2',
        transparent: true,
        opacity: 0.04,
        depthWrite: false,
        roughness: 0.3,
        metalness: 0.2,
      }),
      wheel: new MeshStandardMaterial({
        color: '#8398a8',
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        roughness: 0.75,
        metalness: 0.15,
      }),
      interior: new MeshStandardMaterial({
        color: '#7b8f9f',
        transparent: true,
        opacity: 0.06,
        depthWrite: false,
        roughness: 0.8,
        metalness: 0.05,
      }),
    }),
    [],
  )
  const edgeMaterial = useMemo(
    () =>
      new LineBasicMaterial({
        color: '#6f9bb5',
        transparent: true,
        opacity: 0.3,
      }),
    [],
  )
  const originalMaterials = useRef(new Map<Mesh, Material | Material[]>())
  const edgeObjects = useRef(new Map<Mesh, LineSegments>())

  useEffect(() => {
    if (!model) {
      return
    }
    model.traverse((object) => {
      if (!(object instanceof Mesh)) {
        return
      }
      let kind: 'shell' | 'glass' | 'wheel' | 'interior' | null = null
      let shouldEdge = false
      if (mapModel.shellStrategy === 'lc200') {
        const group = lc200Group(object)
        if (group) {
          kind =
            group === 'Wheels'
              ? 'wheel'
              : group === 'Interior'
                ? 'interior'
                : hasGlass(object)
                  ? 'glass'
                  : 'shell'
          shouldEdge = group === 'Body'
        }
      } else {
        const part = civicTopLevel(object)
        if (part && !mapModel.solidPattern?.test(part)) {
          kind = mapModel.wheelPattern?.test(part)
            ? 'wheel'
            : mapModel.glassPattern?.test(part)
              ? 'glass'
              : 'shell'
          shouldEdge = Boolean(mapModel.edgePattern?.test(part))
        }
      }
      if (!kind) {
        return
      }
      if (!originalMaterials.current.has(object)) {
        originalMaterials.current.set(object, object.material)
      }
      if (shouldEdge && !edgeObjects.current.has(object)) {
        const edges = new LineSegments(
          new EdgesGeometry(object.geometry, 45),
          edgeMaterial,
        )
        edges.name = 'SkeletonEdges'
        object.add(edges)
        edgeObjects.current.set(object, edges)
      }
      const edges = edgeObjects.current.get(object)
      if (skeleton) {
        object.material =
          kind === 'wheel'
            ? ghostMaterials.wheel
            : kind === 'interior'
              ? ghostMaterials.interior
              : kind === 'glass'
                ? ghostMaterials.glass
                : ghostMaterials.shell
        object.castShadow = false
      } else {
        object.material = originalMaterials.current.get(object) ?? object.material
        object.castShadow = true
      }
      if (edges) {
        edges.visible = skeleton
      }
    })
  }, [model, skeleton, ghostMaterials, edgeMaterial, mapModel])

  useEffect(
    () => () => {
      edgeObjects.current.forEach((edge) => edge.geometry.dispose())
      Object.values(ghostMaterials).forEach((material) => material.dispose())
      edgeMaterial.dispose()
    },
    [ghostMaterials, edgeMaterial],
  )

  const groundY = model ? -0.02 : -0.27

  return (
    <div className="vehicle-scene-shell">
      <div
        className="vehicle-scene"
        role="group"
        aria-label="3D vehicle service map. Explore in 3D to rotate and zoom."
      >
      <Canvas
        key={sceneKey}
        shadows
        flat
        dpr={[1, 1.75]}
        camera={{ position: [5.1, 1.95, 4.2], fov: 40 }}
        style={{ touchAction: interactive ? 'none' : 'pan-y' }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <TouchAction interactive={interactive} />
        <color attach="background" args={[background]} />
        <ambientLight intensity={1.25} />
        <pointLight
          position={[0, 1.2, 0]}
          intensity={2.4}
          distance={8}
          decay={2}
          color="#d9e7f2"
        />
        <directionalLight
          position={[5, 8, 5]}
          intensity={1.75}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
        />
        <directionalLight position={[-5, 4, -4]} intensity={0.55} />
        <directionalLight position={[2, -1, 3]} intensity={0.9} color="#cfe4f4" />
        <pointLight position={[0, 3, -3]} intensity={0.35} color={accent} />

        {model ? (
          <>
            <primitive object={model} />
            {mapModel.showMechanicals ? <Mechanicals /> : null}
          </>
        ) : (
          <group position={[0, -0.25, 0]}>
            <Suv accent={accent} skeleton={skeleton} />
          </group>
        )}

        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, groundY, 0]}
          receiveShadow
        >
          <circleGeometry args={[4.8, 64]} />
          <meshStandardMaterial color={platform} roughness={0.95} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, groundY + 0.005, 0]}>
          <ringGeometry args={[4.62, 4.7, 64]} />
          <meshBasicMaterial color={accent} transparent opacity={0.45} />
        </mesh>
        <ContactShadows
          position={[0, groundY + 0.01, 0]}
          opacity={0.42}
          scale={11}
          blur={2.4}
          far={5}
          resolution={512}
          frames={1}
        />

        {/* The renderer drops the first Html portal; reserve it so every pin
            gets a portal and no service point disappears. */}
        <Html position={[0, -50, 0]} zIndexRange={[0, 0]}>
          <span />
        </Html>

        {points.map((point, index) => {
          const [dx, dy] = PIN_OFFSETS[index % PIN_OFFSETS.length]!
          return (
            <Html
              key={point.id}
              position={anchors.get(point.serviceType) ?? point.position}
              center
              zIndexRange={[60, 0]}
            >
              <div className="map-pin-wrap">
                <span
                  className="map-leader"
                  aria-hidden="true"
                  style={{
                    width: `${Math.hypot(dx, dy)}px`,
                    transform: `rotate(${Math.atan2(dy, dx)}rad)`,
                  }}
                />
                <span
                  className={`map-anchor map-anchor--${point.tone}`}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  className={`map-pin map-pin--${point.tone}${point.id === selectedId ? ' is-selected' : ''}`}
                  style={{
                    transform: `translate(-50%, -50%) translate(${dx}px, ${dy}px)`,
                  }}
                  aria-label={`${point.label} location, ${SCHEDULE_STATUS_LABEL[point.status]}`}
                  aria-pressed={point.id === selectedId}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onSelect(point.id)}
                >
                  {index + 1}
                </button>
              </div>
            </Html>
          )
        })}

        <OrbitControls
          enabled={interactive}
          makeDefault
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          minDistance={4.2}
          maxDistance={10}
          minPolarAngle={0.32}
          maxPolarAngle={1.46}
          target={[0, 0.85, 0]}
        />
        <CameraFit
          targetY={mapModel.cameraTargetY}
          distanceScale={mapModel.distanceScale}
        />
      </Canvas>

      <button
        type="button"
        className="vehicle-scene__mode"
        aria-pressed={skeleton}
        onClick={() => setSkeleton((value) => !value)}
      >
        {skeleton ? 'Solid view' : 'Skeleton view'}
      </button>

      {!interactive ? (
        <button
          type="button"
          className="vehicle-scene__explore"
          onClick={() => {
            setSceneKey((key) => key + 1)
            setInteractive(true)
          }}
        >
          Explore in 3D
          <span>Rotate · zoom · tap a point</span>
        </button>
      ) : (
        <div className="vehicle-scene__hint">
          <span>Drag to rotate · pinch or scroll to zoom</span>
          <span className="vehicle-scene__hint-actions">
            <button
              type="button"
              onClick={() => setSceneKey((key) => key + 1)}
            >
              Reset
            </button>
            <button type="button" onClick={() => setInteractive(false)}>
              Done
            </button>
          </span>
        </div>
      )}
      </div>
      <p className="vehicle-diagram__caption">
        3D model adapted from{' '}
        <a
          href={mapModel.credit.sourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          “{mapModel.credit.title}”
        </a>{' '}
        by{' '}
        <a
          href={mapModel.credit.authorUrl}
          target="_blank"
          rel="noreferrer"
        >
          {mapModel.credit.author}
        </a>
        , licensed{' '}
        <a
          href={mapModel.credit.licenseUrl}
          target="_blank"
          rel="noreferrer"
        >
          {mapModel.credit.license}
        </a>
        ; decimated for the app. Not a workshop manual — confirm service
        locations in the owner’s manual.
      </p>
    </div>
  )
}
