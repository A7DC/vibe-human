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
  // Peaks, measured off photos of caps (Wikimedia Commons, reference only): a D-shaped bill about 7 cm long and
  // 19 cm wide, sewn to the band from temple to temple (±span of the peak's centre), tilted down (tilt, rad) and
  // pre-curved down at its sides (curve, native units at the outer corners). Native units are about 2x metres.
  // lift: how far a structured front stands off the head at the top of the front panels.
  const PEAKS: Partial<Record<HatSpec['kind'], { length: number; span: number; tilt: number; curve: number; at: number; lift: number; button: boolean }>> = {
    cap: { length: .145, span: 1.05, tilt: .22, curve: .045, at: 0, lift: .055, button: true },
    trucker: { length: .145, span: 1.05, tilt: .2, curve: .05, at: 0, lift: .075, button: true },
    visor: { length: .15, span: 1.0, tilt: .2, curve: .04, at: 0, lift: 0, button: false },
    reversed: { length: .14, span: 1.05, tilt: -.12, curve: .045, at: Math.PI, lift: .025, button: true },
    flatpeak: { length: .155, span: 1.08, tilt: .05, curve: .004, at: 0, lift: .08, button: true },
    camp: { length: .11, span: 1.0, tilt: .08, curve: .008, at: 0, lift: .03, button: false },
  }
  const peak = PEAKS[kind]
  const round = kind === 'bucket' ? { length: .095, drop: .06, droop: .01 } : kind === 'bell' ? { length: .045, drop: .065, droop: .02 } : null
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
    let edgeRadius = 0, edgeY = 0
    for (let i = 0; i <= crownRows; i++) {
      // A visor's band is a strip about 3.5 cm deep (photos), not a quarter of the crown.
      const t = i / rows, phi = kind === 'visor' ? phiEdge + .34 * i / crownRows : phiEdge + (Math.PI / 2 - .02 - phiEdge) * Math.pow(t, .85)
      const dir = direction(theta, phi), loft = Math.pow(t, 1.5)
      let pad = spec.pad.edge + (spec.pad.crown - spec.pad.edge) * loft
      if (knit && t < .18) pad += .008 // turned-up cuff thickness
      if (kind === 'visor') pad = spec.pad.edge
      // A structured front stands off the forehead: most at the top of the front panels, nothing at the band.
      if (PEAKS[kind]?.lift) {
        const front = Math.max(0, Math.cos(theta - PEAKS[kind]!.at)) ** 1.6
        pad += PEAKS[kind]!.lift * front * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** .8
      }
      const point = centre.clone().addScaledVector(dir, surface(dir) + pad)
      if (kind === 'bucket') {
        // A bucket hat's crown is a frustum (photos): straight sides tapering ~12% to a flat top, never a dome.
        const flat = new THREE.Vector2(point.x - centre.x, point.z - centre.z)
        if (i === 0) { edgeRadius = flat.length(); edgeY = point.y }
        const k = Math.min(1, Math.max(0, (point.y - edgeY) / Math.max(.01, flatTop - edgeY)))
        const wall = edgeRadius * (1 - .12 * k)
        if (flat.length() < wall && point.y < flatTop - .004) { flat.setLength(wall); point.x = centre.x + flat.x; point.z = centre.z + flat.y }
        point.y = Math.min(point.y, flatTop)
      }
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
  if (brimRows && peak) {
    // The bill: a D in plan in the peak's own frame (forward f, across r) from the band to an elliptical edge,
    // tilted down and curved at its sides, with an underside and a rim so it has thickness.
    const f = new THREE.Vector3(Math.sin(peak.at), 0, Math.cos(peak.at)), r = new THREE.Vector3(f.z, 0, -f.x)
    const cols: number[] = []
    for (let j = 0; j < columns; j++) if (fromPeak((j / columns) * Math.PI * 2) <= peak.span + 1e-6) cols.push(j)
    // Order the attached columns across the bill (right to left) and find its front-centre and half-width.
    cols.sort((a, b) => edge[a].dot(r) - edge[b].dot(r))
    const front = Math.max(...cols.map(j => edge[j].dot(f))), half = Math.max(...cols.map(j => Math.abs(edge[j].dot(r)))) * 1.04
    const across = cols.length, rowsOut = brimRows, thick = .008
    const start = positions.length / 3
    for (const side of [0, 1]) for (let ci = 0; ci < across; ci++) {
      const base = edge[cols[ci]], x = base.dot(r), q = Math.max(-1, Math.min(1, x / half))
      const outX = x * 1.04, outZ = front + peak.length * Math.sqrt(Math.max(0, 1 - q * q)) ** .9
      for (let k = 0; k <= rowsOut; k++) {
        const t = k / rowsOut, z0 = base.dot(f), z = z0 + (outZ - z0) * t, xx = x + (outX - x) * t
        const reach = z - z0
        const y = base.y - Math.tan(peak.tilt) * reach - peak.curve * q * q * t * t - (side ? thick : 0)
        const point = r.clone().multiplyScalar(xx).addScaledVector(f, z).setY(y)
        positions.push(point.x, point.y, point.z); uvs.push(.25 + .5 * ci / Math.max(1, across - 1), side ? .72 + .03 * t : .72 + .28 * t)
      }
    }
    const row = rowsOut + 1, under = across * row
    for (let ci = 0; ci < across - 1; ci++) for (let k = 0; k < rowsOut; k++) {
      const a = start + ci * row + k, b = a + row
      indices.push(a, b, a + 1, b, b + 1, a + 1) // top
      indices.push(a + under, a + 1 + under, b + under, b + under, a + 1 + under, b + 1 + under) // underside
    }
    // Rim round the outer edge (and the bill's two ends).
    for (let ci = 0; ci < across - 1; ci++) {
      const a = start + ci * row + rowsOut, b = a + row
      indices.push(a, a + under, b, b, a + under, b + under)
    }
    for (const ci of [0, across - 1]) for (let k = 0; k < rowsOut; k++) {
      const a = start + ci * row + k
      indices.push(a, a + 1, a + under, a + 1, a + 1 + under, a + under)
    }
  } else if (brimRows) {
    const start = positions.length / 3
    for (let j = 0; j <= columns; j++) {
      for (let k = 0; k <= brimRows; k++) {
        const t = k / brimRows, base = edge[j], out = edgeOut[j]
        const length = round!.length * t, drop = round!.drop * t + round!.droop * t * t
        const point = base.clone().addScaledVector(out, length + .006 * t)
        point.y -= drop
        positions.push(point.x, point.y, point.z); uvs.push(j / columns, .72 + .28 * t)
      }
    }
    const brimRow = brimRows + 1
    for (let j = 0; j < columns; j++) for (let k = 0; k < brimRows; k++) {
      const a = start + j * brimRow + k, b = start + (j + 1) * brimRow + k
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  if (peak?.button) {
    // The covered button where the panels meet on top.
    const radius = .012, start = positions.length / 3, lat = 4, lon = 10
    for (let a = 0; a <= lat; a++) for (let b = 0; b <= lon; b++) {
      const polar = a / lat * Math.PI / 2, azimuth = b / lon * Math.PI * 2
      const point = crownTop.clone().add(new THREE.Vector3(Math.sin(polar) * Math.cos(azimuth) * radius, Math.cos(polar) * radius * .7 - .002, Math.sin(polar) * Math.sin(azimuth) * radius))
      positions.push(point.x, point.y, point.z); uvs.push(b / lon * .1, .69)
    }
    for (let a = 0; a < lat; a++) for (let b = 0; b < lon; b++) {
      const p0 = start + a * (lon + 1) + b, p1 = p0 + lon + 1
      indices.push(p0, p0 + 1, p1, p0 + 1, p1 + 1, p1)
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
