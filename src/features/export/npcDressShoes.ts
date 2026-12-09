import * as THREE from 'three/webgpu'
import { footBoundGeometry, footFrames } from './exportGameGarments'

/**
 * Leather dress shoes built on a last, not lofted rings round the foot.
 *
 * Proportions come from side-on reference photos of a plain cap-toe derby and a
 * penny loafer (Wikimedia Commons, reference only): a long, low shoe whose heel
 * counter stands about .28 of its length, an instep rising to the laces and a long
 * falling vamp to a low almond toe that turns toward the big toe and lifts off the
 * ground (toe spring); a separate stacked heel, a waist that clears the ground under
 * the arch, and a welt standing just proud of the upper all the way round.
 *
 * Everything is a fraction of the shoe length L, measured from the back of the heel
 * (t=0) to the tip (t=1). Heights are above the ground.
 */
export type DressShoeKind = 'derby' | 'loafer'

type Table = [number, number][]
/** Smooth (Catmull-Rom) lookup in a [t, value] table. */
function curve(table: Table, t: number) {
  if (t <= table[0][0]) return table[0][1]
  for (let i = 0; i < table.length - 1; i++) {
    const [t1, v1] = table[i], [t2, v2] = table[i + 1]
    if (t > t2) continue
    const v0 = table[Math.max(0, i - 1)][1], v3 = table[Math.min(table.length - 1, i + 2)][1]
    const u = (t - t1) / (t2 - t1), u2 = u * u, u3 = u2 * u
    return .5 * (2 * v1 + (-v0 + v2) * u + (2 * v0 - 5 * v1 + 4 * v2 - v3) * u2 + (-v0 + 3 * v1 - 3 * v2 + v3) * u3)
  }
  return table[table.length - 1][1]
}

// Plan half-width: narrow round heel, waist, widest across the ball (~.68), almond toe.
const HALF_WIDTH: Table = [[.06, .108], [.11, .122], [.25, .128], [.42, .136], [.58, .158], [.68, .165], [.78, .16], [.86, .147], [.9, .134]]
// Centre line drifts toward the big toe from the ball forward (inside edge nearly straight).
const MEDIAL: Table = [[0, 0], [.45, 0], [.75, .008], [1, .016]]
// Sole underside: stacked heel to the breast (.25), a waist off the ground, flat ball, toe spring.
const GROUND: Table = [[0, 0], [.24, 0], [.3, .012], [.42, .018], [.55, .01], [.64, 0], [.84, 0], [.93, .012], [1, .03]]
const HEEL_BREAST = .25
const HEEL_TOP = .088, FOREFOOT_SOLE = .03
// Upper top line / instep / vamp, above the ground.
// Measured off the side-on reference photos (heights over the shoe's length, from the ground).
// LAST: the top of the last (the shoe's continuous dome: over the ankle behind the throat, then the
// instep, laces and the falling vamp). COLLAR: the top line cut out of it behind the throat.
const LAST: Record<DressShoeKind, Table> = {
  derby: [[0, .3], [.1, .33], [.25, .355], [.37, .36], [.5, .345], [.62, .27], [.75, .22], [.85, .185], [.93, .16], [.97, .145], [1, .13]],
  loafer: [[0, .27], [.12, .295], [.3, .31], [.45, .3], [.52, .29], [.58, .265], [.65, .2], [.8, .165], [.9, .14], [.97, .126], [1, .115]],
}
const COLLAR: Record<DressShoeKind, Table> = {
  derby: [[0, .286], [.1, .28], [.2, .279], [.27, .292], [.32, .322], [.37, .36]],
  loafer: [[0, .25], [.12, .252], [.3, .258], [.4, .27], [.44, .295], [.45, .3]],
}
// The foot goes in behind the throat: the derby's quarters close at the laces; a loafer is open further forward.
const THROAT: Record<DressShoeKind, number> = { derby: .37, loafer: .45 }
const WELT = .007

/** Stations along the length: dense at the rounded heel and toe, a near-vertical step at the heel breast. */
function stations() {
  const list: number[] = []
  for (let i = 0; i <= 18; i++) list.push(HEEL_ROUND * (1 - Math.cos(i / 18 * Math.PI / 2)))
  for (let t = HEEL_ROUND + .015; t < HEEL_BREAST - .001; t += .015) list.push(t)
  list.push(HEEL_BREAST - .004, HEEL_BREAST + .006)
  for (let t = HEEL_BREAST + .03; t < .895; t += .025) list.push(t)
  for (let i = 0; i <= 12; i++) list.push(.9 + .1 * Math.sin(i / 12 * Math.PI / 2))
  return [...new Set(list.map(t => Math.round(t * 1e5) / 1e5))].sort((a, b) => a - b)
}

/** Plan half-width with rounded closures at heel (t<.06) and toe (t>.965). */
const HEEL_ROUND = .11
function halfWidth(t: number) {
  if (t < HEEL_ROUND) return curve(HALF_WIDTH, HEEL_ROUND) * Math.sqrt(Math.max(0, 1 - ((HEEL_ROUND - t) / HEEL_ROUND) ** 2))
  if (t > .9) return curve(HALF_WIDTH, .9) * Math.sqrt(Math.max(0, 1 - ((t - .9) / .1) ** 2))
  return curve(HALF_WIDTH, t)
}
const ground = (t: number) => curve(GROUND, t)
/** Top of the sole (where the upper starts): the heel block behind the breast, a thin forefoot sole in front. */
const soleTop = (t: number) => t < HEEL_BREAST ? HEEL_TOP : ground(t) + FOREFOOT_SOLE + Math.max(0, .03 - (t - HEEL_BREAST)) * .9

export function buildDressShoe(body: THREE.SkinnedMesh, kind: DressShoeKind) {
  const feet = footFrames(body)
  const sockFits: SockFit[] = []
  const ts = stations()
  const K = 12 // section points per side of the upper
  const upper = { positions: [] as number[], uv: [] as number[], indices: [] as number[], owner: [] as number[] }
  const sole = { positions: [] as number[], uv: [] as number[], indices: [] as number[], owner: [] as number[] }
  const SOLE_RING = 8
  feet.forEach((foot, f) => {
    const size = foot.bounds.getSize(new THREE.Vector3()), centre = foot.bounds.getCenter(new THREE.Vector3())
    // The shoe runs a little behind the heel and well past the toes.
    const L = size.z * 1.04, z0 = foot.bounds.min.z - L * .02
    // The body's own foot along the shoe: half-width and centre low down, and top height in front of the ankle.
    const src = body.geometry.getAttribute('position')
    const probe = (t: number) => {
      const z = z0 + t * L; let top = 0, minX = Infinity, maxX = -Infinity
      for (const i of foot.indices) {
        if (Math.abs(src.getZ(i) - z) > .015) continue
        const y = src.getY(i); if (y < .2) top = Math.max(top, y)
        if (y < .12) { minX = Math.min(minX, src.getX(i)); maxX = Math.max(maxX, src.getX(i)) }
      }
      return { top: top / L, half: maxX > minX ? (maxX - minX) / 2 / L : 0, cx: maxX > minX ? (maxX + minX) / 2 : NaN }
    }
    const ball = probe(.65), cx = Number.isFinite(ball.cx) ? ball.cx : centre.x
    // Width: the reference outline, let out only where the foot needs room (1.2 cm-ish of ease), smoothed.
    const ease = .012 / L
    // Sample the foot every 5% of the length and dilate (max of neighbours) to read the ball width.
    const samples = Array.from({ length: 21 }, (_, i) => i * .05).map(t => ({ t, ...probe(t) }))
    const envelope = (pick: (p: ReturnType<typeof probe>) => number): Table => samples.map((p, i) => [p.t, Math.max(...[-1, 0, 1].map(d => samples[i + d] ? pick(samples[i + d]) : 0))])
    const footHalf = envelope(p => p.half)
    // The body's foot is hidden under the shoe, so the shoe keeps the reference outline: one scale fitted
    // across the ball (the widest part of the foot), never the lumpy body outline.
    const ballHalf = Math.max(...[.6, .65, .7, .75].map(t => curve(footHalf, t)))
    const k = Math.min(1.15, Math.max(1, (ballHalf + ease) / curve(HALF_WIDTH, .68)))
    // The ankle passes through the collar: wherever it does, let the quarters out so the leg (and sock)
    // never pokes through the leather. Leg section measured between the collar and the sock's top.
    let legMinX = Infinity, legMaxX = -Infinity, legMinZ = Infinity, legMaxZ = -Infinity
    for (let i = 0; i < src.count; i++) {
      if (Math.sign(src.getX(i)) !== foot.sign || src.getY(i) < .235 || src.getY(i) > .27 || Math.abs(src.getX(i)) > .5) continue
      legMinX = Math.min(legMinX, src.getX(i)); legMaxX = Math.max(legMaxX, src.getX(i)); legMinZ = Math.min(legMinZ, src.getZ(i)); legMaxZ = Math.max(legMaxZ, src.getZ(i))
    }
    // This body's ankle is nearly as wide as the ball of its foot (a real one is about two thirds), so the
    // sock tapers it to a real ankle inside the collar instead of the shoe ballooning round it.
    const legCx = (legMinX + legMaxX) / 2, legCz = (legMinZ + legMaxZ) / 2
    const legT = (legCz - z0) / L
    const widths = ts.map(t => halfWidth(t))
    // Fit to the narrowest collar the ankle passes through (the heel cup), with room to spare.
    const collarHalf = .7 * Math.min(halfWidth(legT), halfWidth(.12)) * L * k
    // In depth the ankle must clear the heel cup behind (which leans in) and the throat in front.
    const backRoom = legCz - (z0 + .07 * L), frontRoom = z0 + (THROAT[kind] - .03) * L - legCz
    const scaleZ = Math.min(1, Math.max(.4, Math.min(backRoom / Math.max(1e-6, legCz - legMinZ), frontRoom / Math.max(1e-6, legMaxZ - legCz))))
    sockFits.push({ sign: foot.sign, cx: legCx, cz: legCz, scaleX: Math.min(1, (collarHalf - .006) / ((legMaxX - legMinX) / 2)), scaleZ,
      // Keep a point of the sock inside the shoe's opening: within the heel cup and throat lengthwise and
      // inside the collar's width at that point.
      inside: (x: number, z: number) => {
        const zc = Math.max(z0 + .05 * L, Math.min(z0 + (THROAT[kind] - .03) * L, z)), t = (zc - z0) / L
        const half = .72 * halfWidth(t) * L * k - .004, c = centreLine(t)
        return [Math.max(c - half, Math.min(c + half, x)), zc]
      } })
    const medial = -foot.sign // toward the body's midline
    const wMax = Math.max(...widths) * L
    // Lean the heel a little toward the ankle (capped: a real heel stays nearly in line with the ball).
    const heelCx = Number.isFinite(legMinX) ? cx + Math.max(-.015 * L, Math.min(.015 * L, (legMinX + legMaxX) / 2 - cx)) : cx
    const centreLine = (t: number) => { const b = Math.max(0, Math.min(1, (t - .3) / .35)); return heelCx + (cx - heelCx) * b * b * (3 - 2 * b) + medial * curve(MEDIAL, t) * L }
    // ---- Upper: per station 2K points, right wall (+x side) bottom to top, then left wall top to bottom.
    const uStart = upper.positions.length / 3
    ts.forEach((t, si) => {
      const w = widths[si] * L * k, c = centreLine(t), z = z0 + t * L
      const y0 = soleTop(t) * L
      let top = Math.max(y0 + .002, curve(LAST[kind], t) * L)
      // Round the toe over in profile as well as in plan.
      if (t > .955) top = y0 + (top - y0) * Math.sqrt(Math.max(.02, 1 - ((t - .955) / .045) ** 2))
      const open = t < THROAT[kind]
      // One continuous dome (a superellipse section: upright walls rounding over the top; rounder over the
      // toe, squarer over the instep). Behind the throat the section stops at the collar height, so the
      // opening is cut out of the same surface and the top line hugs in like a real heel cup.
      const n = 2.8 + Math.max(0, Math.min(1, (.85 - t) / .3)) * .8
      const collar = open ? Math.min(top, curve(COLLAR[kind], t) * L) : top
      const thMax = Math.asin(Math.min(1, Math.max(0, (collar - y0) / Math.max(1e-6, top - y0)) ** (n / 2)))
      for (let s = 0; s < 2; s++) for (let i = 0; i < K; i++) {
        const j = s ? K - 1 - i : i, a = j / (K - 1), side = s ? -1 : 1
        const th = a * (open ? thMax : Math.PI / 2)
        const x = w * Math.cos(th) ** (2 / n), y = y0 + (top - y0) * Math.sin(th) ** (2 / n)
        // The heel counter leans in as it rises (a cupped back, not a flat wall).
        const lean = open && t < .2 ? a * a * .03 * L * (1 - t / .2) : 0
        upper.positions.push(c + side * x, y, z + lean)
        upper.uv.push(.5 + side * x / (2 * wMax), t)
        upper.owner.push(f)
      }
    })
    const row = 2 * K
    for (let r = 0; r < ts.length - 1; r++) {
      const bothOpen = ts[r] < THROAT[kind] && ts[r + 1] < THROAT[kind]
      for (let j = 0; j < row - 1; j++) {
        if (bothOpen && j === K - 1) continue // the opening for the foot
        const a = uStart + r * row + j, b = a + 1, c = a + row, d = b + row
        upper.indices.push(a, c, b, b, c, d)
      }
    }
    // ---- Sole: a closed ring per station (welt rim, edge, bevelled underside), proud of the upper by the welt.
    const sStart = sole.positions.length / 3
    ts.forEach((t, si) => {
      const w = widths[si] * L * k + (t > .002 && t < .998 ? WELT * L : 0), c = centreLine(t), z = z0 + t * L
      const top = soleTop(t) * L, bottom = ground(t) * L, bevel = Math.min(w * .5, .004 * L / .3)
      const ring: [number, number][] = [[w, top], [w, top - (top - bottom) * .55], [w - bevel * .4, bottom + (top - bottom) * .08], [w - bevel, bottom],
        [-(w - bevel), bottom], [-(w - bevel * .4), bottom + (top - bottom) * .08], [-w, top - (top - bottom) * .55], [-w, top]]
      ring.forEach(([x, y], i) => {
        sole.positions.push(c + x, y, z)
        sole.uv.push(i / SOLE_RING, (y - bottom) / Math.max(1e-6, top - bottom))
        sole.owner.push(f)
      })
    })
    for (let r = 0; r < ts.length - 1; r++) for (let j = 0; j < SOLE_RING; j++) {
      const a = sStart + r * SOLE_RING + j, b = sStart + r * SOLE_RING + (j + 1) % SOLE_RING, c = a + SOLE_RING, d = b + SOLE_RING
      sole.indices.push(a, c, b, b, c, d)
    }
  })
  return {
    upper: footBoundGeometry(body, feet, upper.positions, upper.uv, upper.indices, upper.owner),
    sole: footBoundGeometry(body, feet, sole.positions, sole.uv, sole.indices, sole.owner),
    sock: buildSock(body, sockFits),
  }
}

/** A dark dress sock: the body's own shin and foot skin (y < .262, the hidden shoe region plus a cuff), lifted
 * off the skin and keeping its skinning and morphs, so it bends at the ankle like the leg. */
type SockFit = { sign: number; cx: number; cz: number; scaleX: number; scaleZ: number; inside: (x: number, z: number) => number[] }
function buildSock(body: THREE.SkinnedMesh, fits: SockFit[]) {
  const g = body.geometry, pos = g.getAttribute('position'), index = g.getIndex()!
  const normals = g.getAttribute('normal') ?? (() => { const c = g.clone(); c.computeVertexNormals(); return c.getAttribute('normal') })()
  const keep: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
    const y = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3
    // Only the ankle above the shoe's top line (the foot itself stays inside the shoe, hidden).
    if (y < .262 && y > .085) keep.push(a, b, c)
  }
  const map = new Map<number, number>(), order: number[] = []
  const indices = keep.map(v => { if (!map.has(v)) { map.set(v, order.length); order.push(v) } return map.get(v)! })
  const lift = .006
  const positions = new Float32Array(order.length * 3)
  order.forEach((v, i) => {
    let x = pos.getX(v) + normals.getX(v) * lift, z = pos.getZ(v) + normals.getZ(v) * lift
    const y = pos.getY(v) + normals.getY(v) * lift
    // Taper below the visible leg (y < .25) down to the ankle that fits the collar.
    const fit = fits.find(f => f.sign === Math.sign(pos.getX(v)))
    if (fit) {
      // Full fit by the collar (~.2); below it the sock's cut edge tucks further in, out of sight.
      const b = Math.max(0, Math.min(1, (.25 - y) / .05)), e = b * b * (3 - 2 * b), tuck = Math.max(0, Math.min(1, (.19 - y) / .06)) * .3
      x = fit.cx + (x - fit.cx) * (1 + (fit.scaleX - 1) * e) * (1 - tuck); z = fit.cz + (z - fit.cz) * (1 + (fit.scaleZ - 1) * e) * (1 - tuck)
      // Below the collar the sock must be inside the leather.
      if (y < .2) [x, z] = fit.inside(x, z)
    }
    positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z
  })
  const copy = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, Type: typeof THREE.Float32BufferAttribute | typeof THREE.Uint16BufferAttribute) => {
    const n = attribute.itemSize, out = new Array(order.length * n)
    order.forEach((v, i) => { for (let c = 0; c < n; c++) out[i * n + c] = attribute.getComponent(v, c) })
    return new Type(out, n)
  }
  const sock = new THREE.BufferGeometry()
  sock.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  if (g.getAttribute('uv')) sock.setAttribute('uv', copy(g.getAttribute('uv'), THREE.Float32BufferAttribute))
  sock.setAttribute('skinIndex', copy(g.getAttribute('skinIndex'), THREE.Uint16BufferAttribute))
  sock.setAttribute('skinWeight', copy(g.getAttribute('skinWeight'), THREE.Float32BufferAttribute))
  sock.setIndex(indices)
  sock.morphTargetsRelative = true
  sock.morphAttributes.position = (g.morphAttributes.position ?? []).map(morph => {
    const delta = new Float32Array(order.length * 3)
    order.forEach((v, i) => {
      delta[i * 3] = morph.getX(v) - (g.morphTargetsRelative ? 0 : pos.getX(v))
      delta[i * 3 + 1] = morph.getY(v) - (g.morphTargetsRelative ? 0 : pos.getY(v))
      delta[i * 3 + 2] = morph.getZ(v) - (g.morphTargetsRelative ? 0 : pos.getZ(v))
    })
    return new THREE.BufferAttribute(delta, 3)
  })
  sock.computeVertexNormals(); sock.computeBoundingBox(); sock.computeBoundingSphere()
  return sock
}
