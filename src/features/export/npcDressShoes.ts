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

/**
 * A shoe on a last, as data. Tables are fractions of the shoe length L; heights are above the ground.
 * - halfWidth: plan half-width (rounded closures at the heel and from `toeStart` to the tip).
 * - ground: the sole's underside (heel block, waist, toe spring). soleTop: where the upper starts.
 * - last: the continuous dome (ankle, instep, vamp, toe). collar: the top line cut out of it behind `throat`.
 */
type LastProfile = {
  halfWidth: Table; widthScale: number; toeStart: number; toePower: number
  ground: Table; soleTop: (t: number) => number
  last: Table; collar: Table; throat: number
  /** Where the toe starts rounding over in profile. */
  toeRound: number
  /** Sole construction: a thin welted leather sole, or a trainer's cupsole/midsole standing proud of the upper. */
  sole: 'welt' | 'cup'
  /** Sole edge stands this far outside the upper (fraction of L). */
  flare: number
  /** The upper's lower edge tucks this far down into a cupsole (fraction of L). */
  tuck: number
  /** Padded collar: the top line rolls inward this far (fraction of L); 0 for a cut leather edge. */
  pad: number
  /** The heel counter leans in as it rises by this much (fraction of L). */
  heelLean: number
  /** The sock: colour and how high it shows above the body's hidden region. */
  sockTop: number
  /** Raised laces from the throat: eyelet rows and where the lacing ends (trainers). */
  laces?: { rows: number; end: number }
  /** A high-top/boot shaft: the walls rise past the ankle and let out round the leg, and the upper part
   * follows the shin when the ankle bends. */
  shaft?: boolean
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
const DRESS_LAST: Record<DressShoeKind, Table> = {
  derby: [[0, .3], [.1, .33], [.25, .355], [.37, .36], [.5, .345], [.62, .27], [.75, .22], [.85, .185], [.93, .16], [.97, .145], [1, .13]],
  loafer: [[0, .27], [.12, .295], [.3, .31], [.45, .3], [.52, .29], [.58, .265], [.65, .2], [.8, .165], [.9, .14], [.97, .126], [1, .115]],
}
const DRESS_COLLAR: Record<DressShoeKind, Table> = {
  derby: [[0, .286], [.1, .28], [.2, .279], [.27, .292], [.32, .322], [.37, .36]],
  loafer: [[0, .25], [.12, .252], [.3, .258], [.4, .27], [.44, .295], [.45, .3]],
}
const dressGround = (t: number) => curve(GROUND, t)
const DRESS: Record<DressShoeKind, LastProfile> = Object.fromEntries((['derby', 'loafer'] as const).map(kind => [kind, {
  halfWidth: HALF_WIDTH, widthScale: 1, toeStart: .9, toePower: 2, ground: GROUND,
  // Top of the sole (where the upper starts): the heel block behind the breast, a thin forefoot sole in front.
  soleTop: (t: number) => t < HEEL_BREAST ? HEEL_TOP : dressGround(t) + FOREFOOT_SOLE + Math.max(0, .03 - (t - HEEL_BREAST)) * .9,
  last: DRESS_LAST[kind], collar: DRESS_COLLAR[kind],
  // The foot goes in behind the throat: the derby's quarters close at the laces; a loafer is open further forward.
  throat: kind === 'derby' ? .37 : .45,
  toeRound: .955, sole: 'welt', flare: .007, tuck: 0, pad: 0, heelLean: .03,
  // Dress socks are mid-calf (photos of men's dress socks): the welt never shows under trousers.
  sockTop: .54,
} satisfies LastProfile])) as Record<DressShoeKind, LastProfile>

/**
 * Trainers, measured off side-on reference photos (Wikimedia Commons, reference only; see
 * docs/clothing-production.md "Trainers on a last"): a cupsole or midsole standing proud of the upper and
 * wrapping up round it, a padded collar that dips under the ankle bone and rises to a heel tab, the tongue
 * standing above the collar at the throat, and a rounder, taller toe box than a dress shoe. Widths are a
 * trainer's (about .37 of the length across the ball against a dress shoe's .33).
 */
export type TrainerStyle = 'classic' | 'runner' | 'skate' | 'bubble' | 'terrace' | 'court' | 'plimsoll' | 'trail' | 'tech' | 'chunkyskate' | 'hightop' | 'basketball' | 'boot'
const TRAINER_WIDTH: Table = [[.06, .118], [.11, .132], [.25, .136], [.42, .15], [.58, .176], [.68, .184], [.78, .181], [.86, .17], [.9, .16]]
type TrainerData = { width?: number; toeStart?: number; heel: number; fore: number; spring: number; collar: Table; throat: number; last: Table; flare?: number; pad?: number; sockTop?: number; shaft?: boolean }
const TRAINERS: Record<TrainerStyle, TrainerData> = {
  // Plain vulcanised skate shoe (canvas/suede, tall rubber foxing): flat, low toe, collar dips under the ankle.
  skate: { heel: .1, fore: .09, spring: .03, throat: .35, flare: .006,
    collar: [[0, .38], [.08, .37], [.17, .33], [.27, .35], [.35, .42]],
    last: [[0, .38], [.2, .4], [.35, .42], [.5, .36], [.62, .3], [.72, .245], [.8, .215], [.89, .19], [1, .175]] },
  // Thick vulcanised skate shoe with puffy tongue and padded collar.
  chunkyskate: { width: 1.08, heel: .11, fore: .1, spring: .03, throat: .36, flare: .008, pad: .03,
    collar: [[0, .42], [.08, .42], [.17, .38], [.28, .39], [.36, .46]],
    last: [[0, .42], [.2, .44], [.36, .46], [.5, .41], [.62, .345], [.72, .29], [.8, .255], [.89, .225], [1, .2]] },
  // Leather court shoe (perforated quarters): slim cupsole, padded heel tab, tongue above the collar.
  court: { heel: .075, fore: .065, spring: .03, throat: .42,
    collar: [[0, .37], [.07, .37], [.16, .31], [.3, .33], [.4, .42], [.42, .44]],
    last: [[0, .37], [.2, .4], [.42, .44], [.5, .4], [.6, .33], [.7, .265], [.77, .225], [.86, .2], [1, .18]] },
  // Classic white low-top: a deeper cupsole and a fuller toe box than the court shoe.
  classic: { width: 1.03, heel: .1, fore: .09, spring: .03, throat: .4, pad: .028,
    collar: [[0, .41], [.07, .41], [.16, .35], [.3, .36], [.38, .43], [.4, .45]],
    last: [[0, .41], [.2, .43], [.4, .45], [.5, .41], [.6, .35], [.7, .29], [.78, .25], [.87, .225], [1, .2]] },
  // Suede terrace trainer: long, low and narrow with a gum sole and a T-toe.
  terrace: { width: .93, heel: .07, fore: .05, spring: .045, throat: .45, flare: .005, pad: .018,
    collar: [[0, .38], [.065, .375], [.13, .33], [.25, .27], [.38, .28], [.43, .33], [.45, .36]],
    last: [[0, .38], [.2, .35], [.45, .36], [.55, .31], [.65, .255], [.75, .205], [.82, .18], [.9, .16], [1, .145]] },
  // Canvas lace-up plimsoll: thin rubber foxing, very low collar, flat toe.
  plimsoll: { width: .97, heel: .075, fore: .075, spring: .02, throat: .4, flare: .004, pad: 0, sockTop: .262,
    collar: [[0, .3], [.1, .29], [.2, .27], [.33, .3], [.4, .33]],
    last: [[0, .3], [.2, .32], [.4, .33], [.5, .3], [.6, .26], [.7, .22], [.8, .19], [.88, .17], [1, .15]] },
  // Chunky running trainer: a thick wedge midsole, padded collar, mesh upper.
  runner: { width: 1.06, heel: .16, fore: .1, spring: .05, throat: .42, flare: .012, pad: .03,
    collar: [[0, .43], [.07, .43], [.16, .37], [.3, .36], [.42, .44]],
    last: [[0, .43], [.2, .44], [.42, .45], [.52, .4], [.62, .34], [.72, .29], [.8, .26], [.88, .24], [1, .22]] },
  // Air-bubble runner: the tallest heel (an air window in it), a high heel tab and a padded tongue.
  bubble: { width: 1.04, heel: .18, fore: .1, spring: .06, throat: .48, flare: .012, pad: .03,
    collar: [[0, .43], [.07, .43], [.15, .38], [.3, .33], [.42, .4], [.48, .46]],
    last: [[0, .43], [.25, .44], [.48, .46], [.55, .42], [.65, .33], [.72, .29], [.8, .26], [.89, .235], [1, .215]] },
  // Trail runner: lugged midsole, strong toe spring, rubber toe bumper.
  trail: { width: 1.03, heel: .1, fore: .09, spring: .06, throat: .43, flare: .012, pad: .025,
    collar: [[0, .42], [.06, .42], [.16, .32], [.3, .34], [.43, .41]],
    last: [[0, .42], [.2, .4], [.43, .41], [.52, .37], [.62, .31], [.72, .27], [.8, .24], [.88, .22], [1, .2]] },
  // Sleek knit runner: sock-like low collar, a thinner midsole, narrow and low over the toe.
  tech: { width: .95, heel: .12, fore: .07, spring: .06, throat: .4, flare: .008, pad: .015,
    collar: [[0, .36], [.07, .35], [.17, .3], [.3, .31], [.4, .37]],
    last: [[0, .36], [.2, .36], [.4, .38], [.5, .34], [.62, .27], [.72, .22], [.8, .19], [.88, .17], [1, .15]] },
  // Canvas high-top: tall rubber foxing, a shaft to about .57 of the length at the heel, laces running up its front.
  hightop: { width: .97, heel: .095, fore: .09, spring: .025, throat: .39, flare: .004, pad: .012, shaft: true,
    collar: [[0, .57], [.1, .565], [.25, .53], [.39, .5]],
    last: [[0, .57], [.2, .55], [.39, .5], [.47, .42], [.55, .34], [.65, .27], [.74, .225], [.82, .2], [.9, .185], [1, .17]] },
  // Leather basketball mid: cupsole, padded collar level round the ankle, perforated toe.
  basketball: { width: 1.03, heel: .085, fore: .07, spring: .03, throat: .4, flare: .01, pad: .03, shaft: true,
    collar: [[0, .56], [.1, .57], [.25, .58], [.4, .56]],
    last: [[0, .56], [.25, .58], [.4, .56], [.52, .45], [.65, .36], [.75, .3], [.84, .26], [.92, .235], [1, .21]] },
  // Six-inch nubuck work boot: lugged sole, padded collar highest over the front, a broad round toe.
  boot: { width: 1.08, heel: .12, fore: .1, spring: .06, throat: .38, flare: .014, pad: .035, shaft: true,
    collar: [[0, .63], [.1, .64], [.25, .66], [.38, .68]],
    last: [[0, .63], [.2, .66], [.38, .68], [.46, .55], [.5, .42], [.57, .36], [.67, .31], [.77, .29], [.87, .255], [.93, .23], [1, .21]] },
}
function trainerProfile(style: TrainerStyle): LastProfile {
  const d = TRAINERS[style]
  // Flat under the heel and ball, a slight waist, toe spring from the ball to the tip.
  const ground: Table = [[0, .004], [.08, 0], [.3, 0], [.45, .006], [.6, 0], [.78, 0], [.9, d.spring * .35], [1, d.spring]]
  // Midsole thickness: the heel's stack running down to the forefoot's by the ball.
  const thickness: Table = [[0, d.heel], [.25, d.heel], [.62, d.fore], [.9, d.fore * .95], [1, d.fore * .9]]
  // The tongue stands as a rounded crown at the throat, not a peak: hold the dome's height either side of it.
  const peak = curve(d.last, d.throat)
  const last = [...d.last.filter(([t]) => Math.abs(t - d.throat) > .07), [d.throat - .06, peak], [d.throat, peak + .004], [d.throat + .05, peak - .006]] as Table
  last.sort((a, b) => a[0] - b[0])
  return {
    halfWidth: TRAINER_WIDTH, widthScale: d.width ?? 1, toeStart: d.toeStart ?? .86, toePower: 2.4, ground,
    soleTop: (t: number) => curve(ground, t) + curve(thickness, t),
    // The toe box keeps its height to the tip and rounds over into a nose (the photos' front is upright).
    last, collar: d.collar, throat: d.throat, toeRound: .89,
    sole: 'cup', flare: d.flare ?? .01, tuck: .012, pad: d.pad ?? .022, heelLean: d.shaft ? .015 : .045, sockTop: d.sockTop ?? (d.shaft ? .262 : .29), laces: trainerLaces(style), shaft: d.shaft,
  }
}

/** Stations along the length: dense at the rounded heel and toe (and the heel breast of a dress shoe). */
function stations(p: LastProfile) {
  const list: number[] = []
  for (let i = 0; i <= 18; i++) list.push(HEEL_ROUND * (1 - Math.cos(i / 18 * Math.PI / 2)))
  if (p.sole === 'welt') {
    for (let t = HEEL_ROUND + .015; t < HEEL_BREAST - .001; t += .015) list.push(t)
    list.push(HEEL_BREAST - .004, HEEL_BREAST + .006)
    for (let t = HEEL_BREAST + .03; t < .895; t += .025) list.push(t)
    for (let i = 0; i <= 12; i++) list.push(.9 + .1 * Math.sin(i / 12 * Math.PI / 2))
  } else {
    for (let t = HEEL_ROUND + .02; t < p.toeStart - .005; t += .022) list.push(t)
    const span = 1 - p.toeStart
    for (let i = 0; i <= 14; i++) list.push(p.toeStart + span * Math.sin(i / 14 * Math.PI / 2))
  }
  for (const t of [p.throat - .004, p.throat + .004]) list.push(t)
  return [...new Set(list.map(t => Math.round(t * 1e5) / 1e5))].sort((a, b) => a - b)
}

/** Plan half-width with rounded closures at the heel and toe. */
const HEEL_ROUND = .11
function halfWidth(p: LastProfile, t: number) {
  if (t < HEEL_ROUND) return curve(p.halfWidth, HEEL_ROUND) * Math.sqrt(Math.max(0, 1 - ((HEEL_ROUND - t) / HEEL_ROUND) ** 2))
  if (t > p.toeStart) return curve(p.halfWidth, p.toeStart) * Math.max(0, 1 - ((t - p.toeStart) / (1 - p.toeStart)) ** p.toePower) ** (1 / p.toePower)
  return curve(p.halfWidth, t)
}

export function buildDressShoe(body: THREE.SkinnedMesh, kind: DressShoeKind) { return buildShoeOnLast(body, DRESS[kind]) }
export function buildTrainer(body: THREE.SkinnedMesh, style: TrainerStyle) { return buildShoeOnLast(body, trainerProfile(style)) }
export const trainerThroat = (style: TrainerStyle) => TRAINERS[style].throat
/** Eyelet rows and where the lacing ends, shared by the lace geometry and the painted facings. */
export function trainerLaces(style: TrainerStyle) {
  const T = TRAINERS[style].throat
  const d = TRAINERS[style]
  if (d.shaft) return { rows: style === 'boot' ? 7 : 8, end: style === 'boot' ? .62 : .74 }
  return { rows: style === 'plimsoll' ? 5 : style === 'terrace' ? 7 : 6, end: style === 'terrace' ? T + .33 : style === 'plimsoll' ? T + .3 : style === 'tech' ? T + .28 : T + .31 }
}
export const isTrainerStyle = (style: string): style is TrainerStyle => style in TRAINERS

function buildShoeOnLast(body: THREE.SkinnedMesh, p: LastProfile) {
  const feet = footFrames(body)
  const sockFits: SockFit[] = []
  const ts = stations(p)
  const K = 12 // section points per side of the upper
  const F = p.pad > 0 ? 1 : 0 // padded collar: one rolled-in point per side
  const upper = { positions: [] as number[], uv: [] as number[], indices: [] as number[], owner: [] as number[] }
  const sole = { positions: [] as number[], uv: [] as number[], indices: [] as number[], owner: [] as number[] }
  const cup = p.sole === 'cup'
  const SOLE_RING = cup ? 12 : 8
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
    const envelope = (pick: (p: ReturnType<typeof probe>) => number): Table => samples.map((s, i) => [s.t, Math.max(...[-1, 0, 1].map(d => samples[i + d] ? pick(samples[i + d]) : 0))])
    const footHalf = envelope(s => s.half)
    // The body's foot is hidden under the shoe, so the shoe keeps the reference outline: one scale fitted
    // across the ball (the widest part of the foot), never the lumpy body outline.
    const ballHalf = Math.max(...[.6, .65, .7, .75].map(t => curve(footHalf, t)))
    const k = Math.min(1.15, Math.max(1, (ballHalf + ease) / curve(p.halfWidth, .68))) * p.widthScale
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
    const widths = ts.map(t => halfWidth(p, t))
    // Fit to the narrowest collar the ankle passes through (the heel cup), with room to spare.
    const collarHalf = .7 * Math.min(halfWidth(p, legT), halfWidth(p, .12)) * L * k
    // In depth the ankle must clear the heel cup behind (which leans in) and the throat in front.
    const backRoom = legCz - (z0 + .07 * L), frontRoom = z0 + (p.throat - .03) * L - legCz
    const scaleZ = Math.min(1, Math.max(.4, Math.min(backRoom / Math.max(1e-6, legCz - legMinZ), frontRoom / Math.max(1e-6, legMaxZ - legCz))))
    // The leg above the body's hidden region (y > .25) is not tapered, so behind the throat the collar
    // stays below it: a trainer's heel tab may rise to it, never past.
    const collarCap = p.shaft ? Infinity : .252 / L
    // The leg's section by height (for a shaft that rises past the ankle).
    const legBands: { y: number; minX: number; maxX: number; minZ: number; maxZ: number }[] = []
    if (p.shaft) for (let yb = .18; yb <= .48; yb += .02) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
      for (let i = 0; i < src.count; i++) {
        const y = src.getY(i), x = src.getX(i)
        if (Math.abs(y - yb) > .015 || Math.sign(x) !== foot.sign || Math.abs(x) > .5) continue
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, src.getZ(i)); maxZ = Math.max(maxZ, src.getZ(i))
      }
      if (maxX > minX) legBands.push({ y: yb, minX, maxX, minZ, maxZ })
    }
    if (p.shaft) console.log(`NPC_STAGE leg side ${foot.sign} z0 ${z0.toFixed(3)} L ${L.toFixed(3)} ` + legBands.map(b => `${b.y.toFixed(2)}:x${b.minX.toFixed(3)}..${b.maxX.toFixed(3)} z${b.minZ.toFixed(3)}..${b.maxZ.toFixed(3)}`).join(' '))
    const legAt = (y: number) => {
      if (!legBands.length || y < legBands[0].y) return null
      // Bands can be missing where the shin's topology is sparse: find the pair around y.
      let i = 0
      while (i < legBands.length - 2 && legBands[i + 1].y <= y) i++
      const a = legBands[i], b = legBands[i + 1] ?? a
      const q = b.y > a.y ? Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y))) : 0, mix = (u: number, v: number) => u + (v - u) * q
      return { minX: mix(a.minX, b.minX), maxX: mix(a.maxX, b.maxX), minZ: mix(a.minZ, b.minZ), maxZ: mix(a.maxZ, b.maxZ) }
    }
    // The lowest point of the top line behind the throat: the sock shows down to here, so it only tapers
    // and tucks below it (a loafer's top line sits ~6 cm under a trainer's padded collar).
    let collarY = Infinity
    for (let t = 0; t <= p.throat; t += .01) collarY = Math.min(collarY, Math.min(curve(p.collar, t), p.sole === 'cup' ? collarCap : Infinity) * L)
    // The sock's half-width round the ankle (the leg's widest 5 mm band 5-9 cm above the top line, about its
    // centre, let out like the sock: buildSock holds this width down into the shoe). A dress shoe's top line
    // grips the foot (photos from behind and the side): the quarters curve in to it instead of gaping round
    // a sock half their width.
    let ankleHalf = 0, heelBack = Infinity
    if (p.sole === 'welt' && Number.isFinite(collarY)) for (let i = 0; i < src.count; i++) {
      const y = src.getY(i), x = src.getX(i)
      if (Math.sign(x) !== foot.sign || Math.abs(x) > .5) continue
      if (y >= collarY + .05 && y <= collarY + .09) ankleHalf = Math.max(ankleHalf, Math.abs(x - legCx))
      if (y >= collarY && y <= collarY + .04) heelBack = Math.min(heelBack, src.getZ(i))
    }
    // The heel counter's top comes forward onto the back of the sock (6 mm of knit, 2 mm of give), so from
    // behind the sock goes straight into the shoe instead of standing in front of a gap.
    const counterBack = Number.isFinite(heelBack) ? Math.max(z0, heelBack - .006 - .002) : z0
    const counterEnd = z0 + .2 * L
    const hugHalf = ankleHalf > 0 ? ankleHalf * (1 + SOCK_EASE) + .006 + .004 : Infinity
    sockFits.push({ sign: foot.sign, cx: legCx, cz: legCz, collarY, scaleX: Math.min(1, (collarHalf - .006) / ((legMaxX - legMinX) / 2)), scaleZ,
      // Keep a point of the sock inside the shoe's opening: within the heel cup and throat lengthwise and
      // inside the collar's width at that point.
      opening: (z: number) => {
        const zc = Math.max(Math.max(z0 + .035 * L, counterBack + .004), Math.min(z0 + (p.throat - .03) * L, z)), t = (zc - z0) / L
        return { c: centreLine(t), half: .93 * halfWidth(p, Math.max(t, .12)) * L * k - .004 - p.pad * L, z: zc }
      },
      inside: (x: number, z: number) => {
        const zc = Math.max(Math.max(z0 + .035 * L, counterBack + .004), Math.min(z0 + (p.throat - .03) * L, z)), t = (zc - z0) / L
        // The inside of the leather (a few mm in from the outer wall), not a narrow channel: 72% squeezed the ankle.
        // Width of the heel cup a little forward of its back curve: the very back of the outline closes to a
        // point, and clamping there pinched the heel into the shoe (seen from behind).
        const half = .93 * halfWidth(p, Math.max(t, .12)) * L * k - .004 - p.pad * L, c = centreLine(t)
        const lo = Math.max(c - half, legCx - hugHalf + .004), hi = Math.min(c + half, legCx + hugHalf - .004)
        return [Math.max(lo, Math.min(hi, x)), zc]
      } })
    const medial = -foot.sign // toward the body's midline
    const wMax = Math.max(...widths) * L * k
    // Lean the heel a little toward the ankle (capped: a real heel stays nearly in line with the ball).
    // A dress shoe's heel cup sits under the ankle (this body's toes turn out, so the ball is ~3.5 cm outside
    // it: capping the lean left the cup gaping on the outside and the sock squeezed against the inside wall).
    const heelCx = !Number.isFinite(legMinX) ? cx : p.sole === 'welt' ? legCx : cx + Math.max(-.015 * L, Math.min(.015 * L, (legMinX + legMaxX) / 2 - cx))
    // Dress shoes run straight from the heel (under the ankle) through the ball, turned out with the foot;
    // blending heel to ball between .3 and .65 bent them like a banana.
    const centreLine = p.sole === 'welt'
      ? (t: number) => heelCx + (cx - heelCx) * t / .65 + medial * curve(MEDIAL, t) * L
      : (t: number) => { const b = Math.max(0, Math.min(1, (t - .3) / .35)); return heelCx + (cx - heelCx) * b * b * (3 - 2 * b) + medial * curve(MEDIAL, t) * L }
    // ---- Upper: per station 2K(+2F) points, right wall (+x side) bottom to top, [rolled collar], then left wall top to bottom.
    const uStart = upper.positions.length / 3
    const section = (t: number, w: number) => {
      const c = centreLine(t), z = z0 + t * L
      const y0 = (p.soleTop(t) - p.tuck) * L
      let top = Math.max(y0 + .002, curve(p.last, t) * L)
      // Round the toe over in profile as well as in plan.
      if (t > p.toeRound) top = y0 + (top - y0) * Math.sqrt(Math.max(.02, 1 - ((t - p.toeRound) / (1 - p.toeRound)) ** 2))
      const open = t < p.throat
      // One continuous dome (a superellipse section: upright walls rounding over the top; rounder over the
      // toe, squarer over the instep). Behind the throat the section stops at the collar height, so the
      // opening is cut out of the same surface and the top line hugs in like a real heel cup.
      const n = 2.8 + Math.max(0, Math.min(1, (.85 - t) / .3)) * .8
      const collarLine = Math.min(curve(p.collar, t), p.sole === 'cup' ? collarCap : Infinity)
      const collar = open ? Math.min(top, collarLine * L) : top
      // A dress shoe's heel counter stands nearly upright to its top line (photos from behind): cut at the
      // collar, the dome had already curled in, so the opening pinched the sock into a wedge. Behind the
      // throat the dome is raised so the collar sits at about half its height, blended back at the throat.
      if (open && p.sole === 'welt') {
        const f = Math.max(0, Math.min(1, (p.throat - t) / .12))
        top = Math.max(top, top + (Math.max(top, y0 + (collar - y0) / .55) - top) * f * f * (3 - 2 * f))
      }
      const thMax = Math.asin(Math.min(1, Math.max(0, (collar - y0) / Math.max(1e-6, top - y0)) ** (n / 2)))
      // Trainers unwrap the section by arc length (u .5 on the top centre line, 0/1 at the sole), so stripes and
      // panels on the walls keep their shape; dress shoes keep the plan view their seams were drawn in.
      const ARC = 48, arc = [0]
      for (let i = 1; i <= ARC; i++) {
        const a0 = (i - 1) / ARC * Math.PI / 2, a1 = i / ARC * Math.PI / 2
        arc.push(arc[i - 1] + Math.hypot(w * (Math.cos(a1) ** (2 / n) - Math.cos(a0) ** (2 / n)), (top - y0) * (Math.sin(a1) ** (2 / n) - Math.sin(a0) ** (2 / n))))
      }
      const arcAt = (th: number) => { const q = th / (Math.PI / 2) * ARC, i = Math.min(ARC - 1, Math.floor(q)); return (arc[i] + (arc[i + 1] - arc[i]) * (q - i)) / Math.max(1e-9, arc[ARC]) }
      const point = (side: number, a: number) => {
        const th = a * (open ? thMax : Math.PI / 2)
        const x = w * Math.cos(th) ** (2 / n), y = y0 + (top - y0) * Math.sin(th) ** (2 / n)
        // The heel counter leans in as it rises (a cupped back, not a flat wall).
        const lean = open && t < .2 ? a * a * p.heelLean * L * (1 - t / .2) : 0
        let wx = x, hug = 0, legX = NaN
        if (open && Number.isFinite(hugHalf)) {
          // The top line curves in to the sock: full last width low down, the sock's width (plus leather) at the top.
          const need = side > 0 ? legCx + hugHalf - c : c - (legCx - hugHalf)
          const q = Math.max(0, Math.min(1, (a - .35) / .65)), f = (p.throat - t) / .06
          const blend = q * q * (3 - 2 * q) * Math.max(0, Math.min(1, f))
          if (need < x) wx = x + (Math.max(need, .25 * x) - x) * blend
        }
        let zTop = z
        if (open && counterBack > z0 && z < counterEnd) {
          const q = Math.max(0, Math.min(1, (a - .35) / .65)), mapped = counterBack + (z - z0) * (counterEnd - counterBack) / (counterEnd - z0)
          zTop = z + (mapped - z) * q * q * (3 - 2 * q)
        }
        if (p.shaft && t < .3) {
          // The back of the shaft leans in to hug the Achilles instead of standing a hand's width behind it.
          const leg = legAt(y)
          if (leg) hug = Math.max(0, leg.minZ - .012 - z0) * Math.max(0, Math.min(1, (y - .1) / .12)) ** 1.5 * (1 - t / .3)
        }
        if (p.shaft && open) {
          // Past the ankle the walls clear the leg's (elliptical) section at this depth, with ease.
          const leg = legAt(y)
          if (leg) {
            const cz = (leg.minZ + leg.maxZ) / 2, hz = (leg.maxZ - leg.minZ) / 2 + .02, dz = (z + lean + hug - cz) / hz
            if (Math.abs(dz) < 1) {
              const cxLeg = (leg.minX + leg.maxX) / 2, hx = (leg.maxX - leg.minX) / 2 * Math.sqrt(1 - dz * dz)
              const need = side > 0 ? cxLeg + hx + .014 - c : c - (cxLeg - hx - .014)
              const ramp = Math.max(0, Math.min(1, (y - .18) / .05))
              wx = Math.max(x, x + (need - x) * ramp)
              legX = need - .014
            }
          }
        }
        return [c + side * wx, y, Math.max(zTop, z + Math.max(lean, hug)), cup ? (1 - arcAt(th)) * wMax : wx, legX]
      }
      /** The section angle whose unwrapped distance from the top centre line is `s` (0 top, 1 sole). */
      const angleAt = (s: number) => { let lo = 0, hi = Math.PI / 2; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (1 - arcAt(m) > s) lo = m; else hi = m } return (lo + hi) / 2 }
      return { c, z, y0, top, n, open, thMax, point, angleAt }
    }
    ts.forEach((t, si) => {
      const w = widths[si] * L * k
      const { c, open, point } = section(t, w)
      const push = (pt: number[], side: number, v = t) => { upper.positions.push(pt[0], pt[1], pt[2]); upper.uv.push(.5 + side * pt[3] / (2 * wMax), v); upper.owner.push(f) }
      for (let i = 0; i < K; i++) push(point(1, i / (K - 1)), 1)
      if (F) for (const side of [1, -1]) {
        // The padded collar rolls in over the top line (and is the tongue's back edge where it closes).
        const top = point(side, 1)
        if (open) {
          // A shaft's padded collar closes in flat to the leg (no dark gap round the shin); a low collar rolls in and down.
          const hugLeg = p.shaft && Number.isFinite(top[4])
          const inX = hugLeg ? Math.max(0, Math.min(Math.abs(top[0] - c) - .004, top[4] + .003)) : Math.max(0, Math.abs(top[0] - c) - p.pad * L)
          const roll = [c + side * inX, top[1] - (hugLeg ? .006 : p.pad * .6 * L), top[2] + (t < .2 ? p.pad * .5 * L * (1 - t / .2) : 0), cup ? Math.max(0, top[3] - .04 * wMax) : inX]
          push(roll, side)
        }
        else push(top, side)
      }
      for (let i = K - 1; i >= 0; i--) push(point(-1, i / (K - 1)), -1)
    })
    const row = 2 * K + 2 * F
    for (let r = 0; r < ts.length - 1; r++) {
      const bothOpen = ts[r] < p.throat && ts[r + 1] < p.throat
      for (let j = 0; j < row - 1; j++) {
        if (bothOpen && j === row / 2 - 1) continue // the opening for the foot
        const a = uStart + r * row + j, b = a + 1, c = a + row, d = b + row
        upper.indices.push(a, c, b, b, c, d)
      }
    }
    // ---- Laces (trainers): a raised flat lace across the vamp at each eyelet row, eyelet to eyelet, lifted
    // off the upper with its edges dropping back to it, so the rows stand proud in profile as on the photos.
    if (p.laces) {
      const { rows, end } = p.laces, ACROSS = 9
      for (let r = 0; r < rows; r++) {
        const tr = p.throat + .025 + r * (end - p.throat - .05) / (rows - 1)
        const taper = 1 - Math.max(0, (tr - end + .08) / .08) * .35, eye = .3 * taper
        const base = upper.positions.length / 3
        const lift = .009 * L, half = .0075 * L
        for (const [dz, dy] of [[-half, 0], [-half * .6, lift], [half * .6, lift], [half, 0]] as const) {
          const t = tr + dz / L, sec = section(t, halfWidth(p, t) * L * k), thEye = sec.angleAt(eye)
          for (let i = 0; i < ACROSS; i++) {
            const q = -1 + 2 * i / (ACROSS - 1), side = q < 0 ? -1 : 1
            const th = Math.PI / 2 - (Math.PI / 2 - thEye) * Math.abs(q)
            const x = Math.max(0, halfWidth(p, t) * L * k * Math.cos(th) ** (2 / sec.n)), y = sec.y0 + (sec.top - sec.y0) * Math.sin(th) ** (2 / sec.n)
            // Lift along the section's outward normal (approximately: the radial direction of the dome).
            const nx = side * x / Math.max(1e-6, halfWidth(p, t) * L * k), ny = (y - sec.y0) / Math.max(1e-6, sec.top - sec.y0), nl = Math.hypot(nx, ny) || 1
            const along = Math.abs(q) * eye
            upper.positions.push(sec.c + side * x + nx / nl * dy, y + ny / nl * dy + .0015 * L, sec.z)
            upper.uv.push(.5 + side * along / 2, tr); upper.owner.push(f)
          }
        }
        for (let band = 0; band < 3; band++) for (let i = 0; i < ACROSS - 1; i++) {
          const a = base + band * ACROSS + i, b = a + 1, c = a + ACROSS, d = b + ACROSS
          upper.indices.push(a, b, c, b, d, c)
        }
      }
    }
    // ---- Sole: a closed ring per station, proud of the upper. Dress: welt rim, edge, bevelled underside.
    // Trainer: a cupsole lip tucked inside the upper, a rounded top edge, upright sidewall, bevelled tread.
    const sStart = sole.positions.length / 3
    ts.forEach((t, si) => {
      const inside = t > .002 && t < .998
      const w0 = widths[si] * L * k, w = w0 + (inside ? p.flare * L : 0), c = centreLine(t), z = z0 + t * L
      const top = p.soleTop(t) * L, bottom = curve(p.ground, t) * L, h = top - bottom, bevel = Math.min(w * .5, .004 * L / .3)
      let half: [number, number][]
      if (cup) {
        const fl = inside ? p.flare * L : 0, lip = Math.max(0, w0 - .008 * L), round = Math.min(.006 * L, h * .25)
        half = [[lip, top], [w0 + fl * .55, top], [w, top - round], [w, bottom + h * .3], [w - bevel * .4, bottom + h * .06], [w - bevel, bottom]]
      } else half = [[w, top], [w, top - h * .55], [w - bevel * .4, bottom + h * .08], [w - bevel, bottom]]
      const ring: [number, number][] = [...half, ...half.slice().reverse().map(([x, y]) => [-x, y] as [number, number])]
      ring.forEach(([x, y], i) => {
        sole.positions.push(c + x, y, z)
        // Trainers: u runs heel to toe (windows, bumpers and stripes sit along the length); dress: round the ring.
        sole.uv.push(cup ? t : i / SOLE_RING, Math.max(0, Math.min(1, (y - bottom) / Math.max(1e-6, h))))
        sole.owner.push(f)
      })
    })
    for (let r = 0; r < ts.length - 1; r++) for (let j = 0; j < SOLE_RING; j++) {
      const a = sStart + r * SOLE_RING + j, b = sStart + r * SOLE_RING + (j + 1) % SOLE_RING, c = a + SOLE_RING, d = b + SOLE_RING
      sole.indices.push(a, c, b, b, c, d)
    }
  })
  const upperGeometry = footBoundGeometry(body, feet, upper.positions, upper.uv, upper.indices, upper.owner)
  if (p.shaft) followLeg(body, upperGeometry, .2, .3)
  return {
    upper: upperGeometry,
    sole: footBoundGeometry(body, feet, sole.positions, sole.uv, sole.indices, sole.owner),
    // A shaft covers the leg: no sock to show through its top.
    sock: p.shaft ? null : buildSock(body, sockFits, p.sockTop),
  }
}

/** Blend a shaft's upper vertices from the foot bone to the leg's own skinning (the nearest body vertex on
 * that side), from `from` to `to` in height, so the shaft bends with the ankle instead of the shin cutting it. */
function followLeg(body: THREE.SkinnedMesh, geometry: THREE.BufferGeometry, from: number, to: number) {
  const src = body.geometry.getAttribute('position'), bodyJoints = body.geometry.getAttribute('skinIndex'), bodyWeights = body.geometry.getAttribute('skinWeight')
  const pos = geometry.getAttribute('position'), joints = geometry.getAttribute('skinIndex'), weights = geometry.getAttribute('skinWeight')
  const candidates: number[] = []
  for (let i = 0; i < src.count; i++) if (src.getY(i) > from - .03 && src.getY(i) < .6 && Math.abs(src.getX(i)) < .5) candidates.push(i)
  for (let v = 0; v < pos.count; v++) {
    const y = pos.getY(v), b0 = Math.max(0, Math.min(1, (y - from) / (to - from))), b = b0 * b0 * (3 - 2 * b0)
    if (b <= 0) continue
    let best = -1, bestD = Infinity
    for (const i of candidates) {
      if (Math.sign(src.getX(i)) !== Math.sign(pos.getX(v))) continue
      const d = (src.getX(i) - pos.getX(v)) ** 2 + (src.getY(i) - y) ** 2 + (src.getZ(i) - pos.getZ(v)) ** 2
      if (d < bestD) { bestD = d; best = i }
    }
    if (best < 0) continue
    const mix = new Map<number, number>()
    for (let c = 0; c < 4; c++) {
      const fj = joints.getComponent(v, c), fw = weights.getComponent(v, c) * (1 - b)
      if (fw > 0) mix.set(fj, (mix.get(fj) ?? 0) + fw)
      const bj = bodyJoints.getComponent(best, c), bw = bodyWeights.getComponent(best, c) * b
      if (bw > 0) mix.set(bj, (mix.get(bj) ?? 0) + bw)
    }
    const top = [...mix].sort((m, n) => n[1] - m[1]).slice(0, 4), total = top.reduce((sum, [, w]) => sum + w, 0) || 1
    for (let c = 0; c < 4; c++) { joints.setComponent(v, c, top[c]?.[0] ?? 0); weights.setComponent(v, c, (top[c]?.[1] ?? 0) / total) }
  }
  joints.needsUpdate = true; weights.needsUpdate = true
}

/** A dark dress sock: the body's own shin and foot skin (y < .262, the hidden shoe region plus a cuff), lifted
 * off the skin and keeping its skinning and morphs, so it bends at the ankle like the leg. */
type SockFit = { sign: number; cx: number; cz: number; collarY: number; opening: (z: number) => { c: number; half: number; z: number }; scaleX: number; scaleZ: number; inside: (x: number, z: number) => number[] }
/** The sock's own UVs: wrapped round each leg (u = arc round the leg, v = height, in the same units), seam
 * on the inner side between the legs. The body's UVs split leg and foot into islands with different
 * orientations, so the knit's ribs changed direction in a line round the ankle. Triangles across the seam
 * get duplicated vertices (u + one turn). */
function sockUvs(sock: THREE.BufferGeometry, fits: SockFit[], ankleHalf: Map<number, number>) {
  const p = sock.getAttribute('position'), index = sock.getIndex()!
  const radius = (sign: number) => Math.max(.03, ankleHalf.get(sign) ?? .06)
  const u = new Float32Array(p.count), v = new Float32Array(p.count), turn = new Float32Array(p.count)
  for (let i = 0; i < p.count; i++) {
    const fit = fits.find(f => f.sign === Math.sign(p.getX(i))) ?? fits[0], r = radius(fit.sign)
    const a = (p.getX(i) - fit.cx) * fit.sign, b = p.getZ(i) - fit.cz
    u[i] = Math.atan2(b, a) * r; v[i] = p.getY(i); turn[i] = 2 * Math.PI * r
  }
  const extra: number[] = [], dup = new Map<number, number>()
  const indices = Array.from(index.array as ArrayLike<number>)
  for (let t = 0; t < indices.length; t += 3) {
    const tri = [indices[t], indices[t + 1], indices[t + 2]]
    const us = tri.map(i => u[i])
    if (Math.max(...us) - Math.min(...us) < turn[tri[0]] / 2) continue
    for (let k = 0; k < 3; k++) {
      const i = tri[k]
      if (u[i] >= 0) continue
      let j = dup.get(i)
      if (j === undefined) { j = p.count + extra.length; extra.push(i); dup.set(i, j) }
      indices[t + k] = j
    }
  }
  const grow = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
    const n = attribute.itemSize, src = attribute.array as ArrayLike<number>
    const Ctor = (attribute.array as { constructor: new (n: number) => ArrayLike<number> & { set(a: ArrayLike<number>, o?: number): void } }).constructor
    const out = new Ctor((p.count + extra.length) * n)
    out.set(src)
    extra.forEach((i, k) => { for (let c = 0; c < n; c++) (out as unknown as number[])[(p.count + k) * n + c] = src[i * n + c] })
    return new THREE.BufferAttribute(out as unknown as THREE.TypedArray, n, (attribute as THREE.BufferAttribute).normalized)
  }
  const count = p.count
  for (const name of Object.keys(sock.attributes)) sock.setAttribute(name, grow(sock.getAttribute(name)))
  for (const name of Object.keys(sock.morphAttributes)) sock.morphAttributes[name] = sock.morphAttributes[name].map(m => grow(m))
  const uv = new Float32Array((count + extra.length) * 2)
  for (let i = 0; i < count; i++) { uv[i * 2] = u[i]; uv[i * 2 + 1] = v[i] }
  extra.forEach((i, k) => { uv[(count + k) * 2] = u[i] + turn[i]; uv[(count + k) * 2 + 1] = v[i] })
  sock.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  sock.setIndex(indices)
}

const SOCK_EASE = .05
function buildSock(body: THREE.SkinnedMesh, fits: SockFit[], sockTop = .262) {
  const g = body.geometry, pos = g.getAttribute('position'), index = g.getIndex()!
  const normals = g.getAttribute('normal') ?? (() => { const c = g.clone(); c.computeVertexNormals(); return c.getAttribute('normal') })()
  const keep: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
    const y = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3, low = Math.min(pos.getY(a), pos.getY(b), pos.getY(c))
    // Only the leg above the shoe's top line (the foot itself stays inside the shoe, hidden). Triangles that
    // straddle the top are kept and their upper corners pulled down to it, so the welt is a clean line.
    // Below the top line only a 2.5 cm skirt is kept, tucked into the opening: the body's foot under it would
    // pull the sock to a point inside the shoe.
    const side = fits.find(f => f.sign === Math.sign(pos.getX(a) + pos.getX(b) + pos.getX(c)))
    if (low < sockTop - .004 && y > Math.max(.085, (side?.collarY ?? 0) - .025)) keep.push(a, b, c)
  }
  const map = new Map<number, number>(), order: number[] = []
  const indices = keep.map(v => { if (!map.has(v)) { map.set(v, order.length); order.push(v) } return map.get(v)! })
  const positions = new Float32Array(order.length * 3)
  // Half-width of the leg (across x, about its centre) in 5 mm bands per side: below the ankle bones the
  // body narrows to the Achilles hollow, which a sock bridges, so it holds the ankle-bone width down.
  const band = (y: number) => Math.round(y / .005), spread = new Map<string, number>()
  for (const v of order) {
    const fit = fits.find(f => f.sign === Math.sign(pos.getX(v))); if (!fit) continue
    const key = `${fit.sign}:${band(pos.getY(v))}`
    spread.set(key, Math.max(spread.get(key) ?? 0, Math.abs(pos.getX(v) - fit.cx)))
  }
  const seamNormal = new Map<string, number[]>()
  for (const v of order) {
    const key = `${pos.getX(v).toFixed(4)},${pos.getY(v).toFixed(4)},${pos.getZ(v).toFixed(4)}`, n = seamNormal.get(key) ?? [0, 0, 0]
    n[0] += normals.getX(v); n[1] += normals.getY(v); n[2] += normals.getZ(v); seamNormal.set(key, n)
  }
  for (const n of seamNormal.values()) { const l = Math.hypot(n[0], n[1], n[2]) || 1; n[0] /= l; n[1] /= l; n[2] /= l }
  const ankleHalf = new Map<number, number>()
  for (const fit of fits) {
    let w = 0
    for (let y = fit.collarY + .05; y <= fit.collarY + .09; y += .005) w = Math.max(w, spread.get(`${fit.sign}:${band(y)}`) ?? 0)
    ankleHalf.set(fit.sign, w)
  }
  // How far the heel reaches behind the leg's centre round the top line (the heel bone, which the shoe's
  // counter is fitted to): below the ankle bones the sock rounds out to it.
  const heelHalf = new Map<number, number>()
  for (const v of order) {
    const fit = fits.find(f => f.sign === Math.sign(pos.getX(v))); if (!fit) continue
    const y = pos.getY(v); if (y < fit.collarY || y > fit.collarY + .04) continue
    heelHalf.set(fit.sign, Math.max(heelHalf.get(fit.sign) ?? 0, fit.cz - pos.getZ(v) + .006))
  }
  order.forEach((v, i) => {
    // Knit stands 6 mm (native) off the skin by the shoe and hugs it at the welt, so no step shows there.
    const above = Math.max(0, Math.min(1, (pos.getY(v) - .3) / Math.max(.01, sockTop - .3)))
    const lift = .006 - .0035 * above
    // Lift along the normal averaged over the body's duplicated seam vertices (leg and covered-foot regions
    // meet at the ankle): each copy's own normal pushed the knit two ways and left a crease round the sock.
    const nk = `${pos.getX(v).toFixed(4)},${pos.getY(v).toFixed(4)},${pos.getZ(v).toFixed(4)}`, nv = seamNormal.get(nk)
    const nx = nv ? nv[0] : normals.getX(v), ny = nv ? nv[1] : normals.getY(v), nz = nv ? nv[2] : normals.getZ(v)
    let x = pos.getX(v) + nx * lift, z = pos.getZ(v) + nz * lift
    const y = Math.min(sockTop, pos.getY(v) + ny * lift)
    // Taper below the visible leg (y < .25) down to the ankle that fits the collar.
    const fit = fits.find(f => f.sign === Math.sign(pos.getX(v)))
    if (fit) {
      // Above the shoe the sock keeps the body's own ankle, heel and instep (photos: the ankle narrows, then
      // the sock flares over the heel into the shoe; squeezing it to the collar made a thin stalk). Over the
      // last 2.5 cm it eases into the shoe's opening, and below the top line it stays inside the leather.
      // Knit bridges the hollows round the ankle bones: let the sock out round the leg's centre line from the
      // lower shin down (this body's bare ankle is about half its calf's width; a socked one reads ~60%).
      const r = Math.max(0, Math.min(1, (.35 - y) / .1)), ease = 1 + SOCK_EASE * r * r * (3 - 2 * r)
      x = fit.cx + (x - fit.cx) * ease; z = fit.cz + (z - fit.cz) * ease
      // Below the ankle bones the body narrows to the heel bone, which a sock bridges: hold the sides out to
      // the ankle-bone width, by angle round the leg (the back stays where it is), never wider: filling the
      // whole opening flared the sock into a bell on the shoe, and per-band widths left a crease.
      const c = fit.collarY, hold = (ankleHalf.get(fit.sign) ?? 0) * (1 + SOCK_EASE)
      const q0 = Math.max(0, Math.min(1, (c + .06 - y) / .04)), q = q0 * q0 * (3 - 2 * q0)
      if (q > 0 && hold > 0) {
        const ax = x - fit.cx, az = z - fit.cz, d = Math.hypot(ax, az) || 1, hb = heelHalf.get(fit.sign) ?? 0
        if (az < 0 && hb > 0) {
          // Behind the leg's centre: out to a rounded heel (ankle-bone width, heel-bone depth), so from behind
          // the sock fills the heel cup instead of narrowing to the Achilles tendon.
          const re = 1 / Math.hypot(ax / d / hold, az / d / hb)
          if (d < re) { const g = (d + (re - d) * q) / d; x = fit.cx + ax * g; z = fit.cz + az * g }
        } else {
          const want = hold * Math.abs(ax) / d
          if (Math.abs(ax) < want) x = fit.cx + Math.sign(ax || 1) * (Math.abs(ax) + (want - Math.abs(ax)) * q)
        }
      }
      // Over the last 2.5 cm it eases inside the shoe's opening, and below the top line stays in the leather.
      const b = Math.max(0, Math.min(1, (c + .025 - y) / .025)), e = b * b * (3 - 2 * b)
      if (e > 0) { const [ix, iz] = fit.inside(x, z); x += (ix - x) * e; z += (iz - z) * e }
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
  sockUvs(sock, fits, ankleHalf)
  sock.computeVertexNormals()
  // The body is split into regions (leg, covered foot) with duplicated seam vertices: average their normals
  // so the knit shades as one piece across the join.
  const sp = sock.getAttribute('position'), sn = sock.getAttribute('normal'), groups = new Map<string, number[]>()
  for (let i = 0; i < sp.count; i++) { const key = `${sp.getX(i).toFixed(4)},${sp.getY(i).toFixed(4)},${sp.getZ(i).toFixed(4)}`; const list = groups.get(key); if (list) list.push(i); else groups.set(key, [i]) }
  for (const list of groups.values()) {
    if (list.length < 2) continue
    let x = 0, y = 0, z = 0
    for (const i of list) { x += sn.getX(i); y += sn.getY(i); z += sn.getZ(i) }
    const l = Math.hypot(x, y, z) || 1
    for (const i of list) sn.setXYZ(i, x / l, y / l, z / l)
  }
  sock.computeBoundingBox(); sock.computeBoundingSphere()
  return sock
}
