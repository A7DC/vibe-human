import * as THREE from 'three/webgpu'
import type { CollarSpec } from './npcWardrobeSpecs'

/** Offline geometry helpers for the NPC wardrobe. All operate in native human5
 * body coordinates (y up, +Z forward) on already rigged garment geometry and
 * carry skin weights and relative build correctives with every new vertex. */

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute

/** Group vertices sharing a position (sewn seams and UV duplicates). */
export function weld(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position'), ids = new Int32Array(p.count), keys = new Map<string, number>(), reps: number[] = []
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`
    let id = keys.get(key)
    if (id === undefined) { id = reps.length; keys.set(key, id); reps.push(i) }
    ids[i] = id
  }
  return { ids, reps, count: reps.length }
}

/** Arm centre line of the T-posed body, sampled in |x| bins. */
export function armAxis(body: THREE.SkinnedMesh) {
  const p = body.geometry.getAttribute('position'), bins = new Map<number, { y: number; z: number; n: number }>()
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(p.getX(i)); if (ax < .4 || p.getY(i) < 2.2) continue
    const key = Math.round(ax / .05), entry = bins.get(key) ?? { y: 0, z: 0, n: 0 }
    entry.y += p.getY(i); entry.z += p.getZ(i); entry.n++; bins.set(key, entry)
  }
  const table = [...bins].sort((a, b) => a[0] - b[0]).map(([key, e]) => ({ x: key * .05, y: e.y / e.n, z: e.z / e.n }))
  return (ax: number) => {
    if (ax <= table[0].x) return table[0]
    for (let i = 1; i < table.length; i++) if (ax <= table[i].x) { const a = table[i - 1], b = table[i], t = (ax - a.x) / (b.x - a.x); return { x: ax, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t } }
    return table[table.length - 1]
  }
}

/** Point on the body axis nearest a garment vertex: torso/arm for tops, legs for trousers. */
export function axisPoint(kind: 'top' | 'bottom', arm: ReturnType<typeof armAxis>, x: number, y: number) {
  if (kind === 'bottom') return y > 1.6 ? new THREE.Vector3(0, y, .025) : new THREE.Vector3(Math.sign(x || 1) * .205, y, .025)
  const ax = Math.abs(x)
  if (ax > .5) { const a = arm(ax); return new THREE.Vector3(Math.sign(x) * ax, a.y, a.z) }
  if (ax > .36 && y > 2.35) { const a = arm(.5), t = (ax - .36) / .14; return new THREE.Vector3(Math.sign(x) * ax * t, y + (a.y - y) * t, .035 + (a.z - .035) * t) }
  return new THREE.Vector3(0, y, .035)
}

/** Area-weighted normals averaged across welded vertices, oriented away from the body axis. */
export function outwardNormals(geometry: THREE.BufferGeometry, kind: 'top' | 'bottom', arm: ReturnType<typeof armAxis>) {
  const p = geometry.getAttribute('position'), index = geometry.index!, { ids, count } = weld(geometry)
  const sums = new Float32Array(count * 3), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3()
  for (let i = 0; i < index.count; i += 3) {
    const ia = index.getX(i), ib = index.getX(i + 1), ic = index.getX(i + 2)
    a.fromBufferAttribute(p, ia); b.fromBufferAttribute(p, ib); c.fromBufferAttribute(p, ic)
    n.subVectors(c, b).cross(a.clone().sub(b))
    // Orient each face individually: panels may be wound in either direction.
    const centre = a.clone().add(b).add(c).divideScalar(3)
    if (n.dot(centre.clone().sub(axisPoint(kind, arm, centre.x, centre.y))) < 0) n.negate()
    for (const v of [ia, ib, ic]) { sums[ids[v] * 3] += n.x; sums[ids[v] * 3 + 1] += n.y; sums[ids[v] * 3 + 2] += n.z }
  }
  const normals = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    n.set(sums[ids[i] * 3], sums[ids[i] * 3 + 1], sums[ids[i] * 3 + 2]).normalize()
    normals[i * 3] = n.x; normals[i * 3 + 1] = n.y; normals[i * 3 + 2] = n.z
  }
  return normals
}

/** Rebuild base and corrective normals after a final shape edit. */
export function refreshNormals(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position')
  geometry.computeVertexNormals()
  const baseNormal = geometry.getAttribute('normal')
  geometry.morphAttributes.normal = (geometry.morphAttributes.position ?? []).map(morph => {
    const target = new THREE.BufferGeometry(), positions = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) { positions[i * 3] = p.getX(i) + morph.getX(i); positions[i * 3 + 1] = p.getY(i) + morph.getY(i); positions[i * 3 + 2] = p.getZ(i) + morph.getZ(i) }
    target.setAttribute('position', new THREE.BufferAttribute(positions, 3)); target.setIndex(geometry.index!.clone()); target.computeVertexNormals()
    const normal = target.getAttribute('normal'), values = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) { values[i * 3] = normal.getX(i) - baseNormal.getX(i); values[i * 3 + 1] = normal.getY(i) - baseNormal.getY(i); values[i * 3 + 2] = normal.getZ(i) - baseNormal.getZ(i) }
    target.dispose(); return new THREE.BufferAttribute(values, 3)
  })
  geometry.computeBoundingBox(); geometry.computeBoundingSphere()
}

/** Puffer volume: displace every vertex along its welded outward normal. Sewn
 * seams stay closed because welded vertices share one direction. Relative build
 * correctives are unchanged, so the volume follows every body build. */
export function puffGarment(geometry: THREE.BufferGeometry, amount: number, arm: ReturnType<typeof armAxis>) {
  const p = geometry.getAttribute('position'), normals = outwardNormals(geometry, 'top', arm)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i)
    // Slightly less loft right at the shoulder line and cuffs keeps the arm joint readable.
    const cuff = 1 - .45 * THREE.MathUtils.smoothstep(Math.abs(x), 1.25, 1.43)
    const scale = amount * cuff * (y > 2.75 && Math.abs(x) < .3 ? .6 : 1)
    p.setXYZ(i, x + normals[i * 3] * scale, y + normals[i * 3 + 1] * scale, p.getZ(i) + normals[i * 3 + 2] * scale)
  }
  p.needsUpdate = true
  refreshNormals(geometry)
}

function combine(entries: [THREE.BufferGeometry, number, number][], attribute: 'skinIndex', weightName: 'skinWeight') {
  const weights = new Map<number, number>()
  for (const [geometry, vertex, amount] of entries) {
    const j = geometry.getAttribute(attribute), w = geometry.getAttribute(weightName)
    for (let c = 0; c < 4; c++) { const bone = j.getComponent(vertex, c), value = w.getComponent(vertex, c) * amount; if (value > 0) weights.set(bone, (weights.get(bone) ?? 0) + value) }
  }
  const strongest = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4), total = strongest.reduce((sum, e) => sum + e[1], 0) || 1
  return [0, 1, 2, 3].map(c => [strongest[c]?.[0] ?? 0, (strongest[c]?.[1] ?? 0) / total]) as [number, number][]
}

/** The garment's actual sewn neckline: the welded open boundary loop with the
 * highest centre, ordered by angle from the front (+Z), clockwise seen from above. */
export function neckLoop(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute('position'), index = geometry.index!, { ids, reps } = weld(geometry)
  const edges = new Map<string, { a: number; b: number; count: number }>()
  for (let i = 0; i < index.count; i += 3) for (let c = 0; c < 3; c++) {
    const a = ids[index.getX(i + c)], b = ids[index.getX(i + (c + 1) % 3)]; if (a === b) continue
    const key = a < b ? `${a}:${b}` : `${b}:${a}`, edge = edges.get(key)
    if (edge) edge.count++; else edges.set(key, { a, b, count: 1 })
  }
  const parent = new Map<number, number>()
  const find = (x: number): number => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(x, r); return r }
  const open = [...edges.values()].filter(e => e.count === 1)
  for (const e of open) { if (!parent.has(e.a)) parent.set(e.a, e.a); if (!parent.has(e.b)) parent.set(e.b, e.b); parent.set(find(e.a), find(e.b)) }
  const groups = new Map<number, Set<number>>()
  for (const e of open) for (const v of [e.a, e.b]) { const r = find(v); const g = groups.get(r) ?? new Set(); g.add(v); groups.set(r, g) }
  let best: number[] | null = null, bestY = -Infinity
  for (const group of groups.values()) {
    const list = [...group], my = list.reduce((s, v) => s + p.getY(reps[v]), 0) / list.length, mx = list.reduce((s, v) => s + Math.abs(p.getX(reps[v])), 0) / list.length
    if (list.length >= 8 && mx < .3 && my > bestY) { bestY = my; best = list }
  }
  if (!best) throw new Error('Garment has no sewn neckline loop')
  const cx = best.reduce((s, v) => s + p.getX(reps[v]), 0) / best.length, cz = best.reduce((s, v) => s + p.getZ(reps[v]), 0) / best.length
  const angle = (v: number) => (Math.atan2(p.getX(reps[v]) - cx, p.getZ(reps[v]) - cz) + Math.PI * 2) % (Math.PI * 2)
  const vertices = best.map(v => reps[v]).sort((a, b) => angle(ids[a]) - angle(ids[b]))
  return { vertices, centre: new THREE.Vector3(cx, bestY, cz), angle: (vertex: number) => angle(ids[vertex]) }
}

/** Nearest surface sample on a mesh, with its barycentric source vertices. */
function closestOnSurface(geometry: THREE.BufferGeometry, point: THREE.Vector3) {
  const p = geometry.getAttribute('position'), index = geometry.index!, triangle = new THREE.Triangle(), q = new THREE.Vector3()
  let best = { distance: Infinity, point: new THREE.Vector3(), vertices: [0, 0, 0], bary: new THREE.Vector3(), normal: new THREE.Vector3() }
  for (let i = 0; i < index.count; i += 3) {
    const v = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    triangle.a.fromBufferAttribute(p, v[0]); triangle.b.fromBufferAttribute(p, v[1]); triangle.c.fromBufferAttribute(p, v[2])
    triangle.closestPointToPoint(point, q)
    const d = q.distanceToSquared(point)
    if (d < best.distance) best = { distance: d, point: q.clone(), vertices: v, bary: triangle.getBarycoord(q, new THREE.Vector3()) ?? new THREE.Vector3(1, 0, 0), normal: triangle.getNormal(new THREE.Vector3()) }
  }
  return best
}

/** A collar band grown from the sewn neckline. Standing rows copy the neckline's
 * own skin weights and correctives; conformed (fold-down) rows lie on the shirt
 * and copy the interpolated weights/correctives of the surface beneath them. */
export function buildCollarBand(garment: THREE.BufferGeometry, spec: CollarSpec) {
  const loop = neckLoop(garment), p = garment.getAttribute('position')
  const morphs = garment.morphAttributes.position ?? []
  // Arc-length resample of the closed loop.
  const loopPoints = loop.vertices.map(v => new THREE.Vector3().fromBufferAttribute(p, v))
  const cumulative = [0]
  for (let i = 1; i <= loopPoints.length; i++) cumulative.push(cumulative[i - 1] + loopPoints[i % loopPoints.length].distanceTo(loopPoints[i - 1]))
  const total = cumulative[cumulative.length - 1], samples = spec.samples ?? 56
  type Sample = { position: THREE.Vector3; a: number; b: number; t: number; angle: number }
  const all: Sample[] = []
  for (let s = 0; s < samples; s++) {
    // Start at the front centre (angle 0) so an open collar has its gap at the front.
    const d = (s / samples) * total
    let k = 1; while (k < cumulative.length - 1 && cumulative[k] < d) k++
    const t = (d - cumulative[k - 1]) / Math.max(1e-9, cumulative[k] - cumulative[k - 1])
    const a = loop.vertices[(k - 1) % loop.vertices.length], b = loop.vertices[k % loop.vertices.length]
    const position = loopPoints[(k - 1) % loopPoints.length].clone().lerp(loopPoints[k % loopPoints.length], t)
    all.push({ position, a, b, t, angle: (Math.atan2(position.x - loop.centre.x, position.z - loop.centre.z) + Math.PI * 2) % (Math.PI * 2) })
  }
  all.sort((x, y) => x.angle - y.angle)
  const gap = (spec.frontGap ?? 0) * Math.PI
  const ring = gap > 0 ? all.filter(s => s.angle > gap && s.angle < Math.PI * 2 - gap) : all
  const closed = gap <= 0
  const rows = spec.profile.length, columns = ring.length
  const positions: number[] = [], uvs: number[] = [], joints: number[] = [], weights: number[] = []
  const morphValues = morphs.map(() => [] as number[])
  const up = new THREE.Vector3(0, 1, 0)
  ring.forEach((sample, column) => {
    const radial = new THREE.Vector3(sample.position.x - loop.centre.x, 0, sample.position.z - loop.centre.z).normalize()
    // Collar points: leaf rows lengthen toward an open front.
    const fromGap = closed ? 1 : Math.min(sample.angle - gap, Math.PI * 2 - gap - sample.angle) / .5
    const tip = 1 + ((spec.pointLength ?? 1) - 1) * (1 - THREE.MathUtils.smoothstep(fromGap, 0, 1))
    const baseWeights = combine([[garment, sample.a, 1 - sample.t], [garment, sample.b, sample.t]], 'skinIndex', 'skinWeight')
    spec.profile.forEach(([out, rise], row) => {
      const leaf = spec.conformFrom !== undefined && row >= spec.conformFrom
      let position = sample.position.clone().addScaledVector(radial, out * (leaf ? tip : 1)).addScaledVector(up, rise * (leaf ? tip : 1))
      let w = baseWeights
      let delta = morphs.map(m => new THREE.Vector3().fromBufferAttribute(m, sample.a).lerp(new THREE.Vector3().fromBufferAttribute(m, sample.b), sample.t))
      if (leaf) {
        const hit = closestOnSurface(garment, position)
        const normal = hit.normal.clone(); if (normal.dot(radial.clone().add(up.clone().multiplyScalar(.5))) < 0) normal.negate()
        // Lie on the shirt at a small fixed clearance, a little further at the edge row.
        const clearance = .011 + .004 * (row - spec.conformFrom!) / Math.max(1, rows - 1 - spec.conformFrom!)
        position = hit.point.clone().addScaledVector(normal, clearance)
        w = combine(hit.vertices.map((v, c) => [garment, v, hit.bary.getComponent(c)] as [THREE.BufferGeometry, number, number]), 'skinIndex', 'skinWeight')
        delta = morphs.map(m => hit.vertices.reduce((sum, v, c) => sum.addScaledVector(new THREE.Vector3().fromBufferAttribute(m, v), hit.bary.getComponent(c)), new THREE.Vector3()))
      }
      positions.push(position.x, position.y, position.z)
      uvs.push(column / Math.max(1, columns - (closed ? 0 : 1)), row / (rows - 1))
      for (const [bone, weight] of w) { joints.push(bone); weights.push(weight) }
      delta.forEach((value, m) => morphValues[m].push(value.x, value.y, value.z))
    })
  })
  // The fold-down leaves were dropped onto the shirt one sample at a time, so they pick up its seams and
  // wrinkles and the outer edge looks frayed. A real collar is a stiff knitted piece: smooth each leaf row
  // round the neck (ends of an open collar stay put). The stand is smoothed too (a finely draped neckline is
  // wavy); only the sewn row stays on the neckline.
  for (let pass = 0; pass < 6; pass++) for (let row = 1; row < rows; row++) {
    const before = positions.slice()
    for (let c = 0; c < columns; c++) {
      if (!closed && (c === 0 || c === columns - 1)) continue
      const prev = ((c - 1 + columns) % columns) * rows + row, next = ((c + 1) % columns) * rows + row, at = c * rows + row
      for (let k = 0; k < 3; k++) positions[at * 3 + k] = before[at * 3 + k] * .5 + (before[prev * 3 + k] + before[next * 3 + k]) * .25
    }
  }
  const indices: number[] = []
  const segmentCount = closed ? columns : columns - 1
  for (let c = 0; c < segmentCount; c++) for (let r = 0; r < rows - 1; r++) {
    const a = c * rows + r, b = ((c + 1) % columns) * rows + r
    indices.push(a, b, a + 1, b, b + 1, a + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4))
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4))
  geometry.setIndex(indices)
  geometry.morphTargetsRelative = true
  geometry.morphAttributes.position = morphValues.map(values => new THREE.Float32BufferAttribute(values, 3))
  refreshNormals(geometry)
  geometry.userData.collar = { samples: columns, rows, closed, neckline: loop.vertices.length }
  return geometry
}

/** Copy the triangles of a garment that a UV mask touches, lifted slightly off
 * the surface. With an alpha-tested mask this gives crisp trims and pockets that
 * share the garment's exact skinning and build correctives. */
export function buildMaskOverlay(source: THREE.BufferGeometry, mask: (u: number, v: number) => number, offset: number, kind: 'top' | 'bottom', arm: ReturnType<typeof armAxis>) {
  const uv = source.getAttribute('uv'), index = source.index!, normals = outwardNormals(source, kind, arm)
  const selected: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const v = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    let hit = false
    for (let s = 0; s <= 6 && !hit; s++) for (let t = 0; t <= 6 - s && !hit; t++) {
      const w0 = s / 6, w1 = t / 6, w2 = 1 - w0 - w1
      const u = uv.getX(v[0]) * w0 + uv.getX(v[1]) * w1 + uv.getX(v[2]) * w2, vv = uv.getY(v[0]) * w0 + uv.getY(v[1]) * w1 + uv.getY(v[2]) * w2
      if (mask(u, vv) > 0) hit = true
    }
    if (hit) selected.push(...v)
  }
  if (!selected.length) return null
  const map = new Map<number, number>(), order: number[] = [], indices: number[] = []
  for (const v of selected) { if (!map.has(v)) { map.set(v, order.length); order.push(v) } indices.push(map.get(v)!) }
  const copy = (attribute: Attr) => {
    const values = new Float32Array(order.length * attribute.itemSize)
    order.forEach((v, i) => { for (let c = 0; c < attribute.itemSize; c++) values[i * attribute.itemSize + c] = attribute.getComponent(v, c) })
    return values
  }
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(copy(source.getAttribute('position')), 3)
  order.forEach((v, i) => position.setXYZ(i, position.getX(i) + normals[v * 3] * offset, position.getY(i) + normals[v * 3 + 1] * offset, position.getZ(i) + normals[v * 3 + 2] * offset))
  geometry.setAttribute('position', position)
  geometry.setAttribute('uv', new THREE.BufferAttribute(copy(uv), 2))
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(copy(source.getAttribute('skinIndex'))), 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(copy(source.getAttribute('skinWeight')), 4))
  geometry.setIndex(indices)
  geometry.morphTargetsRelative = true
  geometry.morphAttributes.position = (source.morphAttributes.position ?? []).map(m => new THREE.BufferAttribute(copy(m), 3))
  refreshNormals(geometry)
  return geometry
}

/** Remove correctives that are zero on this garment (jaw width on clothes) and
 * rebuild the dictionary so the exported target names stay aligned. Build mass
 * targets are always retained; their absence is an error. */
export function pruneZeroMorphs(mesh: THREE.SkinnedMesh) {
  const dictionary = mesh.morphTargetDictionary ?? {}, geometry = mesh.geometry
  const names = Object.entries(dictionary).sort((a, b) => a[1] - b[1]).map(([name]) => name)
  const keep = names.filter((name, i) => {
    if (name.startsWith('id.body.global.mass')) return true
    const values = geometry.morphAttributes.position?.[i]
    if (!values) return false
    for (let k = 0; k < values.array.length; k++) if (Math.abs(values.array[k]) > 1e-7) return true
    return false
  })
  for (const required of ['id.body.global.mass.neg', 'id.body.global.mass.pos']) if (!keep.includes(required)) throw new Error(`${mesh.name} lacks build morph ${required}`)
  const indices = keep.map(name => dictionary[name])
  for (const key of Object.keys(geometry.morphAttributes) as ('position' | 'normal')[]) geometry.morphAttributes[key] = indices.map(i => geometry.morphAttributes[key]![i]).filter(Boolean)
  mesh.morphTargetDictionary = Object.fromEntries(keep.map((name, i) => [name, i]))
  mesh.morphTargetInfluences = keep.map(() => 0)
  return names.filter(name => !keep.includes(name))
}
