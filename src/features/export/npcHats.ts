import * as THREE from 'three/webgpu'
import type { HatSpec } from './npcWardrobeSpecs'

/** Head-fitted hat geometry in native head coordinates. The crown is a dome of
 * rays from the cranium centre, placed at the actual outer head surface plus a
 * clearance, so it follows this head's skull (and covers the ears for beanies).
 * u runs around the head (front centre at u=0/1); crown v∈[0,.7], brim [.72,1]. */
export function buildHatGeometry(head: THREE.SkinnedMesh, spec: HatSpec) {
  const geometry = head.geometry, p = geometry.getAttribute('position')
  geometry.computeBoundingBox()
  const top = geometry.boundingBox!.max.y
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
  const columns = 32, rows = 12, brimRows = spec.kind === 'beanie' ? 0 : spec.kind === 'cap' ? 6 : 5
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  const edge: THREE.Vector3[] = [], edgeOut: THREE.Vector3[] = []
  const flatTop = top + spec.pad.crown - .012
  for (let j = 0; j <= columns; j++) {
    const theta = (j / columns) * Math.PI * 2
    // Elevation at which the head surface reaches the requested lower edge.
    let phiEdge = -1.0
    for (let phi = -1.1; phi < 1.3; phi += .02) {
      const dir = direction(theta, phi), y = centre.y + dir.y * surface(dir)
      if (y >= cut(theta)) { phiEdge = phi; break }
    }
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, phi = phiEdge + (Math.PI / 2 - .02 - phiEdge) * Math.pow(t, .85)
      const dir = direction(theta, phi), loft = Math.pow(t, 1.5)
      let pad = spec.pad.edge + (spec.pad.crown - spec.pad.edge) * loft
      if (spec.kind === 'beanie' && t < .18) pad += .008 // turned-up cuff thickness
      const point = centre.clone().addScaledVector(dir, surface(dir) + pad)
      if (spec.kind === 'bucket') point.y = Math.min(point.y, flatTop)
      positions.push(point.x, point.y, point.z); uvs.push(j / columns, .7 * t)
      if (i === 0) { edge.push(point); edgeOut.push(new THREE.Vector3(dir.x, 0, dir.z).normalize()) }
    }
  }
  const crownRow = rows + 1
  for (let j = 0; j < columns; j++) for (let i = 0; i < rows; i++) {
    const a = j * crownRow + i, b = (j + 1) * crownRow + i
    indices.push(a, a + 1, b, b, a + 1, b + 1)
  }
  if (brimRows) {
    const start = positions.length / 3
    for (let j = 0; j <= columns; j++) {
      const theta = (j / columns) * Math.PI * 2, front = Math.cos(theta)
      for (let k = 0; k <= brimRows; k++) {
        const t = k / brimRows, base = edge[j], out = edgeOut[j]
        let length: number, drop: number
        if (spec.kind === 'cap') {
          // Peak only over the front ±80°, curved down at its sides.
          const along = Math.abs(Math.atan2(Math.sin(theta), Math.cos(theta)))
          const reach = along < 1.25 ? Math.pow(Math.cos(along / 1.25 * Math.PI / 2), .5) : 0
          length = .17 * reach * t; drop = .02 * t * t + .035 * Math.pow(Math.sin(along), 2) * t * reach
          if (front < 0) length = 0
        } else { length = .085 * t; drop = .07 * t + .012 * t * t }
        const point = base.clone().addScaledVector(out, length + (spec.kind === 'cap' ? .004 : .006) * t)
        point.y -= drop
        positions.push(point.x, point.y, point.z); uvs.push(j / columns, .72 + .28 * t)
      }
    }
    const brimRow = brimRows + 1
    for (let j = 0; j < columns; j++) {
      const theta0 = (j / columns) * Math.PI * 2, theta1 = ((j + 1) / columns) * Math.PI * 2
      if (spec.kind === 'cap' && (Math.abs(Math.atan2(Math.sin(theta0), Math.cos(theta0))) > 1.25 || Math.abs(Math.atan2(Math.sin(theta1), Math.cos(theta1))) > 1.25)) continue
      for (let k = 0; k < brimRows; k++) {
        const a = start + j * brimRow + k, b = start + (j + 1) * brimRow + k
        indices.push(a, b, a + 1, b, b + 1, a + 1)
      }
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
