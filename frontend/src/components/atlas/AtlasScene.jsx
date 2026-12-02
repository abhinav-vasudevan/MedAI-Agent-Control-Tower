// The 3D anatomical atlas: sixteen translucent printed plates, one per agent.
// Scroll progress (a framer-motion MotionValue, read inside useFrame so it
// never re-renders React) assembles the exploded stack; live agent status
// slides a plate out of the stack ("depth is state"). Rendering pauses
// entirely while the hero is off-screen.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { PLATES } from '../../lib/agents'

const W = 3.2
const H = 2.2
const TEX_W = 1024
const TEX_H = Math.round((TEX_W * H) / W)

const INK = '#151a24'
const ARTERY = '#c22f28'
const VEIN = '#2343b5'

const FILL = {
  idle: new THREE.Color('#fbfbf8'),
  running: new THREE.Color('#b9c6f2'),
  healing: new THREE.Color('#f3d68f'),
  failed: new THREE.Color('#f1b2ab'),
  attention: new THREE.Color('#f1b2ab'),
  healthy: new THREE.Color('#ffffff'),
  healed: new THREE.Color('#d3dcf6'),
}
// Resting wash per plate group, like the separate colour stones of a
// chromolithographed atlas: journey ultramarine, human vermilion, logistics
// ochre, oversight graphite.
const GROUP_OF = {
  ems_dispatch: 'journey', intake: 'journey', triage: 'journey', imaging: 'journey', labs: 'journey',
  diagnosis: 'journey', router: 'journey', clinical_review: 'human', discharge_planning: 'human',
  pharmacy: 'logistics', bed_allocation: 'logistics', billing: 'logistics', post_discharge: 'logistics',
  vitals_monitor: 'oversight', supervisor: 'oversight', verifier: 'oversight',
}
const REST = {
  journey: new THREE.Color('#e3e8f8'),
  human: new THREE.Color('#f8e1de'),
  logistics: new THREE.Color('#f7eed8'),
  oversight: new THREE.Color('#e6e8ea'),
}
const SLIDE = { idle: 0, healthy: 0, healed: 0, running: 1.15, healing: 1.3, failed: 1.6, attention: 1.45 }

// seeded random so every plate's engraving is distinct but stable
function rng(seed) {
  let s = seed * 9301 + 49297
  return () => {
    s = (s * 9301 + 49297) % 233280
    return s / 233280
  }
}

function roundedRect(w, h, r) {
  const s = new THREE.Shape()
  const x = -w / 2
  const y = -h / 2
  s.moveTo(x + r, y)
  s.lineTo(x + w - r, y)
  s.quadraticCurveTo(x + w, y, x + w, y + r)
  s.lineTo(x + w, y + h - r)
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  s.lineTo(x + r, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - r)
  s.lineTo(x, y + r)
  s.quadraticCurveTo(x, y, x + r, y)
  return s
}

// Each plate is printed once onto a canvas: numeral, agent name, and an
// engraved contour figure with hatching and a leader line — the atlas look.
function printPlate(plate) {
  const c = document.createElement('canvas')
  c.width = TEX_W
  c.height = TEX_H
  const g = c.getContext('2d')
  const r = rng(plate.n * 7 + 3)
  const accent = plate.human ? ARTERY : INK

  // contour figure (right half): nested organic loops
  const cx = TEX_W * 0.68 + (r() - 0.5) * 60
  const cy = TEX_H * 0.5 + (r() - 0.5) * 40
  const rx = 150 + r() * 70
  const ry = 105 + r() * 50
  const wob = Array.from({ length: 5 }, () => r() * Math.PI * 2)
  const loop = (k) => {
    g.beginPath()
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.05) {
      const n = 1 + 0.09 * Math.sin(3 * a + wob[0]) + 0.06 * Math.sin(5 * a + wob[1]) + 0.04 * Math.sin(2 * a + wob[2])
      const x = cx + Math.cos(a) * rx * k * n
      const y = cy + Math.sin(a) * ry * k * n
      if (a === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
    g.closePath()
  }
  g.lineWidth = 2.2
  for (let i = 0; i < 6; i++) {
    g.strokeStyle = `rgba(21,26,36,${0.78 - i * 0.09})`
    loop(1 - i * 0.15)
    g.stroke()
  }
  // section hatching clipped to the inner loop
  g.save()
  loop(0.55)
  g.clip()
  g.strokeStyle = plate.human ? 'rgba(194,47,40,0.72)' : 'rgba(35,67,181,0.62)'
  g.lineWidth = 2
  for (let x = cx - 260; x < cx + 260; x += 11) {
    g.beginPath()
    g.moveTo(x, cy - 200)
    g.lineTo(x + 140, cy + 200)
    g.stroke()
  }
  g.restore()

  // leader line from the figure to the reference numeral
  const lx = cx - rx * 0.4
  const ly = cy - ry * 0.25
  g.strokeStyle = accent
  g.fillStyle = accent
  g.lineWidth = 2
  g.beginPath()
  g.arc(lx, ly, 6, 0, Math.PI * 2)
  g.fill()
  g.beginPath()
  g.moveTo(lx, ly)
  g.quadraticCurveTo(lx - 90, ly - 60, 330, 210)
  g.stroke()

  // text
  g.fillStyle = accent
  // caption at the head of the plate
  g.font = '500 28px "JetBrains Mono Variable", monospace'
  g.fillText(`PLATE ${plate.numeral}`, 56, 88)
  g.font = '400 26px "Inter Variable", sans-serif'
  g.fillStyle = 'rgba(21,26,36,0.62)'
  g.fillText(plate.human ? 'Human in the loop' : 'Real model call', 56, 128)

  // The plate's title runs along its near edge: in the exploded staircase
  // that band is the one strip of every plate left uncovered, so each plate
  // stays nameable at a glance.
  const baseY = TEX_H - 52
  g.fillStyle = accent
  g.font = '600 44px "JetBrains Mono Variable", monospace'
  g.fillText(plate.numeral, 56, baseY)
  const numW = g.measureText(plate.numeral).width
  g.fillStyle = INK
  g.font = '650 62px "Bricolage Grotesque Variable", sans-serif'
  g.fillText(plate.short, 56 + numW + 26, baseY)
  g.strokeStyle = 'rgba(21,26,36,0.35)'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(56, baseY + 22)
  g.lineTo(TEX_W - 56, baseY + 22)
  g.stroke()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function damp(current, target, lambda, dt) {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt))
}

function PlateMesh({ plate, index, count, progress, state, focused, dimmed, hovered, onHover, geom, edges }) {
  const group = useRef()
  const fillMat = useRef()
  const edgeMat = useRef()
  const texture = useMemo(() => printPlate(plate), [plate])
  const slide = useRef(0)
  const tint = useRef(FILL.idle.clone())

  useEffect(() => () => texture.dispose(), [texture])

  useFrame((_, dt) => {
    const p = progress.get()
    const g = group.current
    if (!g) return
    // Exploded, the plates rise as a receding staircase so every printed face
    // stays readable; assembled, they collapse into one tight stack.
    const t = index - (count - 1) / 2
    const open = 1 - p
    const y = t * THREE.MathUtils.lerp(0.045, 0.27, open)
    const z = -t * 0.24 * open
    const x = -t * 0.1 * open
    const targetSlide = (SLIDE[state] ?? 0) + (hovered ? 0.7 : 0) + (focused ? 0.55 : 0)
    slide.current = damp(slide.current, targetSlide, 7, dt)
    g.position.set(x + slide.current, y, z)

    tint.current.lerp(state === "idle" || state === "healthy" ? REST[GROUP_OF[plate.id]] : FILL[state] || FILL.idle, 1 - Math.exp(-6 * dt))
    fillMat.current.color.copy(tint.current)
    const base = state === 'idle' ? 0.72 : 0.88
    fillMat.current.opacity = damp(fillMat.current.opacity, dimmed ? 0.22 : base, 6, dt)
    edgeMat.current.opacity = damp(edgeMat.current.opacity, dimmed ? 0.25 : 0.85, 6, dt)
  })

  const edgeColor = state === 'failed' || state === 'attention' ? ARTERY : state === 'running' ? VEIN : INK

  return (
    <group ref={group}>
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <mesh
          geometry={geom}
          renderOrder={index * 2}
          onPointerOver={(e) => { e.stopPropagation(); onHover(plate.id) }}
          onPointerOut={() => onHover(null)}
        >
          <meshBasicMaterial ref={fillMat} transparent opacity={0.6} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={geom} renderOrder={index * 2 + 1} position={[0, 0, 0.001]}>
          <meshBasicMaterial map={texture} transparent depthWrite={false} side={THREE.DoubleSide} opacity={dimmed ? 0.35 : 1} />
        </mesh>
        <lineSegments geometry={edges} renderOrder={index * 2 + 1}>
          <lineBasicMaterial ref={edgeMat} color={edgeColor} transparent opacity={0.85} depthWrite={false} />
        </lineSegments>
      </group>
    </group>
  )
}

function Stack({ progress, states, focus, hoveredId, onHover }) {
  const root = useRef()
  const geom = useMemo(() => {
    const g = new THREE.ShapeGeometry(roundedRect(W, H, 0.07), 6)
    // ShapeGeometry has no UVs in [0,1] for our rect; remap them
    const pos = g.attributes.position
    const uv = new Float32Array(pos.count * 2)
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) / W + 0.5
      uv[i * 2 + 1] = pos.getY(i) / H + 0.5
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    return g
  }, [])
  const edges = useMemo(() => new THREE.EdgesGeometry(geom), [geom])
  useEffect(() => () => { geom.dispose(); edges.dispose() }, [geom, edges])

  useFrame((state, dt) => {
    const p = progress.get()
    const r = root.current
    if (!r) return
    const targetY = -0.45 + p * 0.8 + state.pointer.x * 0.08
    const targetX = 0.06 + state.pointer.y * 0.04
    r.rotation.y = damp(r.rotation.y, targetY, 4, dt)
    r.rotation.x = damp(r.rotation.x, targetX, 4, dt)
    r.position.y = damp(r.position.y, THREE.MathUtils.lerp(-0.2, -0.3, p), 4, dt)
  })

  return (
    <group ref={root}>
      {PLATES.map((plate, i) => (
        <PlateMesh
          key={plate.id}
          plate={plate}
          index={i}
          count={PLATES.length}
          progress={progress}
          state={states[plate.id] || 'idle'}
          focused={focus.has(plate.id)}
          dimmed={focus.size > 0 && !focus.has(plate.id)}
          hovered={hoveredId === plate.id}
          onHover={onHover}
          geom={geom}
          edges={edges}
        />
      ))}
    </group>
  )
}

export default function AtlasScene({ progress, states, focus, onHover, hoveredId }) {
  const wrap = useRef()
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '120px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    document.body.style.cursor = hoveredId ? 'pointer' : ''
    return () => { document.body.style.cursor = '' }
  }, [hoveredId])

  return (
    <div ref={wrap} className="absolute inset-0">
      <Canvas
        frameloop={visible ? 'always' : 'never'}
        dpr={[1, 1.75]}
        gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        camera={{ position: [8.4, 7.6, 9.8], fov: 32, near: 0.1, far: 100 }}
        onCreated={({ camera }) => camera.lookAt(0, 0, 0)}
        onPointerMissed={() => onHover(null)}
      >
        <Stack progress={progress} states={states} focus={focus} hoveredId={hoveredId} onHover={onHover} />
      </Canvas>
    </div>
  )
}
