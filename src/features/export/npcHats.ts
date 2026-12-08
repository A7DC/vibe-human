import * as THREE from 'three/webgpu'
import type { HatSpec } from './npcWardrobeSpecs'

/** Head-fitted hat geometry in native head coordinates. The crown is a dome of
 * rays from the cranium centre, placed at the actual outer head surface plus a
 * clearance, so it follows this head's skull (and covers the ears for beanies).
 * u runs around the head (front centre at u=0/1); crown v∈[0,.7], brim [.72,1]. */
const hashLump = (a: number, b: number) => { const s = Math.sin(a * 91.7 + b * 47.3) * 43758.5453; return s - Math.floor(s) }

export function buildHatGeometry(head: THREE.SkinnedMesh, spec: HatSpec) {
  const geometry = head.geometry, p = geometry.getAttribute('position')
  // Rest pose only: computeBoundingBox also spans the morph targets, and the fat shape lifts the
  // crown, which made every hat ~6 cm too tall.
  const top = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute).max.y
  let zSum = 0, n = 0
  for (let i = 0; i < p.count; i++) if (p.getY(i) > top - .25) { zSum += p.getZ(i); n++ }
  const centre = new THREE.Vector3(0, top - .2, zSum / n)
  const probe = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', geometry.getAttribute('position')).setIndex(geometry.index), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  probe.updateMatrixWorld(true)
  const raycaster = new THREE.Raycaster()
  const direction = (theta: number, phi: number) => new THREE.Vector3(Math.sin(theta) * Math.cos(phi), Math.sin(phi), Math.cos(theta) * Math.cos(phi))
  const surface = (dir: THREE.Vector3) => {
    raycaster.set(centre, dir)
    const hits = raycaster.intersectObject(probe, false)
    return hits.length ? hits[hits.length - 1].distance : .12
  }
  const cut = (theta: number) => {
    const c = Math.cos(theta)
    return spec.cut.side + (spec.cut.front - spec.cut.side) * Math.pow(Math.max(0, c), 1.3) + (spec.cut.back - spec.cut.side) * Math.pow(Math.max(0, -c), 1.3)
  }
  const kind = spec.kind
  // Peak: length, sideways span (rad from the peak centre), droop at the tip and
  // at the sides, and its direction (reversed caps wear the peak at the back).
  const PEAKS: Partial<Record<HatSpec['kind'], { length: number; span: number; drop: number; curve: number; at: number }>> = {
    cap: { length: .17, span: 1.25, drop: .02, curve: .035, at: 0 },
    trucker: { length: .165, span: 1.25, drop: .022, curve: .04, at: 0 },
    visor: { length: .17, span: 1.3, drop: .02, curve: .03, at: 0 },
    reversed: { length: .16, span: 1.25, drop: .02, curve: .035, at: Math.PI },
    flatpeak: { length: .19, span: 1.3, drop: .004, curve: .003, at: 0 },
    camp: { length: .12, span: 1.2, drop: .006, curve: .004, at: 0 },
  }
  const peak = PEAKS[kind]
  const round = kind === 'bucket' ? { length: .085, drop: .07, droop: .012 } : kind === 'bell' ? { length: .045, drop: .065, droop: .02 } : null
  const knit = kind === 'beanie' || kind === 'bobble'
  const columns = 32, rows = 12, brimRows = peak ? 6 : round ? 5 : 0
  // A visor is only the headband: crown rows stop after the band.
  const crownRows = kind === 'visor' ? 3 : rows
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const edge: THREE.Vector3[] = [], edgeOut: THREE.Vector3[] = []
  const flatTop = top + spec.pad.crown - .012
  let crownTop = new THREE.Vector3(0, -Infinity, 0)
  for (let j = 0; j <= columns; j++) {
    const theta = (j / columns) * Math.PI * 2
    // Elevation at which the head surface reaches the requested lower edge.
    let phiEdge = -1.0
    for (let phi = -1.1; phi < 1.3; phi += .02) {
      const dir = direction(theta, phi), y = centre.y + dir.y * surface(dir)
      if (y >= cut(theta)) { phiEdge = phi; break }
    }
    for (let i = 0; i <= crownRows; i++) {
      const t = i / rows, phi = phiEdge + (Math.PI / 2 - .02 - phiEdge) * Math.pow(t, .85)
      const dir = direction(theta, phi), loft = Math.pow(t, 1.5)
      let pad = spec.pad.edge + (spec.pad.crown - spec.pad.edge) * loft
      if (knit && t < .18) pad += .008 // turned-up cuff thickness
      if (kind === 'visor') pad = spec.pad.edge
      const point = centre.clone().addScaledVector(dir, surface(dir) + pad)
      if (kind === 'bucket') point.y = Math.min(point.y, flatTop)
      positions.push(point.x, point.y, point.z); uvs.push(j / columns, .7 * t)
      if (point.y > crownTop.y) crownTop = point.clone()
      if (i === 0) { edge.push(point); edgeOut.push(new THREE.Vector3(dir.x, 0, dir.z).normalize()) }
    }
  }
  const crownRow = crownRows + 1
  for (let j = 0; j < columns; j++) for (let i = 0; i < crownRows; i++) {
    const a = j * crownRow + i, b = (j + 1) * crownRow + i
    indices.push(a, a + 1, b, b, a + 1, b + 1)
  }
  // Angle of a column from the peak centre (0 at the peak, π opposite).
  const fromPeak = (theta: number) => Math.abs(Math.atan2(Math.sin(theta - (peak?.at ?? 0)), Math.cos(theta - (peak?.at ?? 0))))
  if (brimRows) {
    const start = positions.length / 3
    for (let j = 0; j <= columns; j++) {
      const theta = (j / columns) * Math.PI * 2
      for (let k = 0; k <= brimRows; k++) {
        const t = k / brimRows, base = edge[j], out = edgeOut[j]
        let length: number, drop: number
        if (peak) {
          // Peak only over ±span of its centre, curved down at its sides.
          const along = fromPeak(theta)
          const reach = along < peak.span ? Math.pow(Math.cos(along / peak.span * Math.PI / 2), .5) : 0
          length = peak.length * reach * t; drop = peak.drop * t * t + peak.curve * Math.pow(Math.sin(along), 2) * t * reach
        } else { length = round!.length * t; drop = round!.drop * t + round!.droop * t * t }
        const point = base.clone().addScaledVector(out, length + (peak ? .004 : .006) * t)
        point.y -= drop
        positions.push(point.x, point.y, point.z); uvs.push(j / columns, .72 + .28 * t)
      }
    }
    const brimRow = brimRows + 1
    for (let j = 0; j < columns; j++) {
      if (peak && (fromPeak((j / columns) * Math.PI * 2) > peak.span || fromPeak(((j + 1) / columns) * Math.PI * 2) > peak.span)) continue
      for (let k = 0; k < brimRows; k++) {
        const a = start + j * brimRow + k, b = start + (j + 1) * brimRow + k
        indices.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
  }
  if (kind === 'bobble') {
    // Pompom: a lumpy sphere sitting into the crown (uv v in [.72,1]).
    const radius = .062, middle = crownTop.clone().add(new THREE.Vector3(0, radius * .62, 0)), start = positions.length / 3, lat = 10, lon = 16
    for (let a = 0; a <= lat; a++) for (let b = 0; b <= lon; b++) {
      const polar = a / lat * Math.PI, azimuth = b / lon * Math.PI * 2, lump = 1 + (hashLump(a, b % lon) - .5) * .18
      const dir = new THREE.Vector3(Math.sin(polar) * Math.cos(azimuth), Math.cos(polar), Math.sin(polar) * Math.sin(azimuth))
      const point = middle.clone().addScaledVector(dir, radius * (a === 0 || a === lat ? 1 : lump))
      positions.push(point.x, point.y, point.z); uvs.push(b / lon, .72 + .28 * a / lat)
    }
    for (let a = 0; a < lat; a++) for (let b = 0; b < lon; b++) {
      const p0 = start + a * (lon + 1) + b, p1 = p0 + lon + 1
      indices.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1)
    }
  }
  const result = new THREE.BufferGeometry()
  result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  result.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  result.setIndex(indices)
  // Drop vertices no triangle uses (side columns of the cap peak).
  const used = new Set(indices), remap = new Map<number, number>(), keptPositions: number[] = [], keptUvs: number[] = []
  for (let i = 0; i < positions.length / 3; i++) if (used.has(i)) { remap.set(i, keptPositions.length / 3); keptPositions.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]); keptUvs.push(uvs[i * 2], uvs[i * 2 + 1]) }
  result.setAttribute('position', new THREE.Float32BufferAttribute(keptPositions, 3))
  result.setAttribute('uv', new THREE.Float32BufferAttribute(keptUvs, 2))
  result.setIndex(indices.map(i => remap.get(i)!))
  result.computeVertexNormals()
  probe.geometry.dispose(); (probe.material as THREE.Material).dispose()
  return { geometry: result, metrics: { headTop: top, centre: centre.toArray(), edgeHeights: edge.map(e => +e.y.toFixed(3)).filter((_, i) => i % 8 === 0) } }
}
