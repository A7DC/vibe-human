import * as THREE from 'three/webgpu'
import type { PatternPanel } from '../clothing/document/types'
import { evaluateEdgeAt } from '../clothing/geometry/patternSampling'
import type { CollarSpec, HatSpec, ShoeStyle, TopFabric, TrouserFabric } from './npcWardrobeSpecs'
import { trainerLaces, trainerThroat, type TrainerStyle } from './npcDressShoes'

/** Tint-neutral greyscale fabric maps for the NPC wardrobe. Every feature is
 * painted in PATTERN space (native units) on the actual sewn panel outlines, so
 * stitch/rib widths stay physically consistent between cuts. White material
 * colour × these maps = the runtime colourway. No logos, names or brand trims. */

type Range = { panelId: string; start: number; count: number }
type Poly = { kind: string; points: { x: number; y: number }[] }

const clamp = THREE.MathUtils.clamp
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }

export function greyTexture(name: string, width: number, height: number, shade: (x: number, y: number) => number, alpha?: (x: number, y: number) => number) {
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, value = Math.round(clamp(shade(x, y), 0, 255))
    pixels[i] = pixels[i + 1] = pixels[i + 2] = value; pixels[i + 3] = alpha ? Math.round(clamp(alpha(x, y), 0, 255)) : 255
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat)
  texture.name = name; texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true; texture.needsUpdate = true
  return texture
}

function segmentDistance(px: number, py: number, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((px - a.x) * dx + (py - a.y) * dy) / Math.max(1e-12, dx * dx + dy * dy), 0, 1)
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy)
}
function polyDistance(px: number, py: number, poly: Poly) {
  let d = Infinity
  for (let i = 1; i < poly.points.length; i++) d = Math.min(d, segmentDistance(px, py, poly.points[i - 1], poly.points[i]))
  return d
}
/**
 * Topstitching: a dashed thread line `at` (native units, ~2× metres) from an edge, as on real
 * sportswear (6 mm beside seams, just above rib bands). Dashes run along the panel (X + Y phase).
 */
function topstitch(distance: number, at: number, X: number, Y: number, depth = .955) {
  if (Math.abs(distance - at) > .0022) return 1
  return ((((X + Y) / .014) % 1 + 1) % 1) < .62 ? depth : 1
}

/** Panel edges as native-unit polylines (pattern unit .004; y grows downward). */
function panelPolylines(panel: PatternPanel, classify: (edgeId: string) => string, scaleY = 1): Poly[] {
  return panel.edges.map(edge => {
    const count = edge.curve === 'cubic' ? 24 : 1
    const points = Array.from({ length: count + 1 }, (_, i) => { const p = evaluateEdgeAt(panel as never, edge as never, i / count); return { x: p.x * .004, y: p.y * .004 * scaleY } })
    return { kind: classify(edge.id), points }
  })
}
function panelBounds(panel: PatternPanel) {
  const points = Object.values(panel.points), xs = points.map(p => p.x), ys = points.map(p => p.y)
  return { minX: Math.min(...xs) * .004, minY: Math.min(...ys) * .004, width: (Math.max(...xs) - Math.min(...xs)) * .004, height: (Math.max(...ys) - Math.min(...ys)) * .004 }
}

function baseShade(base: TopFabric['base'] | TrouserFabric['base'], x: number, y: number) {
  switch (base) {
    case 'cotton': return 244 + Math.sin(x * Math.PI * .5) * Math.sin(y * Math.PI * .5) * 1.5 + (hash(x >> 2, y >> 2) - .5) * 2
    case 'pique': return 240 + ((x % 3 === 0 && y % 3 === 0) ? -9 : 0) + ((x + y) % 2 ? 1.5 : -1.5)
    case 'fleece': return 238 + (hash(x >> 3, y >> 3) - .5) * 5 + (hash(x, y) - .5) * 3
    case 'polar': return 236 + (hash(x >> 1, y >> 1) - .5) * 12 + (hash(x >> 4, y >> 4) - .5) * 6
    case 'nylon': return 236 + (hash(x >> 4, y >> 2) - .5) * 3
    case 'shell': return 234 + Math.sin((x + Math.sin(y * .21) * 9) * .37) * 4 + (hash(x >> 3, y >> 1) - .5) * 5 // crinkled shell nylon
    case 'tricot': return 238 + ((y % 2) ? 2 : -2)
    case 'twill': return 238 + (((x + y * 2) % 5) < 2 ? 2.5 : -1.5) + (hash(x >> 3, y) - .5) * 2
    case 'denim': return 214 + (((x + y * 2) % 6) < 3 ? 7 : -5) + (hash(x, 0) - .5) * 8 + (hash(x >> 1, y >> 4) - .5) * 6
    case 'jersey': return 238 + (hash(x, y) - .5) * 3 + ((x % 2) ? 1 : -1)
    case 'suiting': return 240 + (((x + y) % 4) < 2 ? 1.2 : -1.2) + (hash(x >> 2, y >> 2) - .5) * 1.5 // fine worsted twill
    case 'cord': { const w = x % 5; return 236 + (w === 0 ? -9 : w === 1 || w === 4 ? -3 : 3) + (hash(x >> 2, y >> 3) - .5) * 4 } // wales run down the leg
  }
}

export type TopFabricResult = { map: THREE.DataTexture; trim?: { map: THREE.DataTexture; mask: (u: number, v: number) => number } }

/** Pack the front panel into v∈[0,.5] and the back into [.5,1] of a 512² atlas.
 * Call once per draped geometry (after any hood is fitted to the raw UVs). */
export function packTopAtlas(geometry: THREE.BufferGeometry) {
  const ranges = geometry.userData.panelVertexRanges as Range[] | undefined
  if (!ranges || ranges.length !== 2) throw new Error('NPC top painter needs the two sewn panel ranges')
  if (geometry.userData.fabricAtlas) throw new Error('Top atlas already packed')
  const uv = geometry.getAttribute('uv')
  for (const range of ranges) for (let i = range.start; i < range.start + range.count; i++) uv.setY(i, (1 / 512 + uv.getY(i) * (254 / 512)) + (range.panelId.includes('back') ? .5 : 0))
  uv.needsUpdate = true; geometry.userData.fabricAtlas = 'npc-v-stack'
}

/** Paint a packed top atlas from the edited sewing pattern. */
export function paintTopFabric(panels: Record<string, PatternPanel>, fabric: TopFabric, name: string): TopFabricResult {
  const size = 512, half = 256
  const info = (['torso-front', 'torso-back'] as const).map(id => {
    const panel = panels[id]; if (!panel) throw new Error(`Missing panel ${id}`)
    const classify = (edge: string) => edge === 'neck' ? 'neck' : edge === 'hem' ? 'hem' : edge.endsWith('sleeve-opening') ? 'cuff' : edge.endsWith('sleeve-top') ? 'sleeve-top' : edge.endsWith('shoulder') ? 'shoulder' : edge.endsWith('sleeve-underarm') ? 'underarm' : edge.endsWith('side') ? 'side' : 'seam'
    const polys = panelPolylines(panel, classify), bounds = panelBounds(panel)
    const neck = polys.find(p => p.kind === 'neck')!, neckY = Math.max(...neck.points.map(p => p.y)), hemY = bounds.minY + bounds.height
    const shoulder = panel.points[`${id}-right-shoulder`], underarm = panel.points[`${id}-right-underarm`], neckEdge = panel.points[`${id}-neck-right`], hem = panel.points[`${id}-right-hem`]
    return { id, polys, bounds, neckY, hemY, shoulderX: Math.abs(shoulder.x) * .004, shoulderY: shoulder.y * .004, front: id === 'torso-front',
      underarm: { x: Math.abs(underarm.x) * .004, y: underarm.y * .004 }, neckEdge: { x: Math.abs(neckEdge.x) * .004, y: neckEdge.y * .004 }, hem: { x: Math.abs(hem.x) * .004, y: hem.y * .004 } }
  })
  const trimRaster = new Uint8Array(size * size)
  const shadeAt = (px: number, py: number) => {
    const side = py >= half ? 1 : 0, panel = info[side]
    const u = clamp((px + .5) / size, 0, 1), v = clamp(((py - side * half) - 1 + .5) / 254, 0, 1)
    const X = panel.bounds.minX + u * panel.bounds.width, Y = panel.bounds.minY + v * panel.bounds.height, ax = Math.abs(X)
    let shade = baseShade(fabric.base, px, py)
    const d: Record<string, number> = { neck: Infinity, hem: Infinity, cuff: Infinity, seam: Infinity, 'sleeve-top': Infinity, shoulder: Infinity, underarm: Infinity, side: Infinity }
    for (const poly of panel.polys) d[poly.kind] = Math.min(d[poly.kind], polyDistance(X, Y, poly))
    d.seam = Math.min(d.seam, d.shoulder, d.underarm, d.side)
    const sleeveZone = ax > panel.shoulderX + .06
    // Quilted channels: horizontal on the body, around the arm on the sleeves.
    if (fabric.quilt) {
      const coordinate = sleeveZone ? ax - panel.shoulderX : Y - panel.neckY, c = ((coordinate / fabric.quilt) % 1 + 1) % 1
      const loft = Math.sin(Math.PI * c)
      shade *= .66 + .34 * Math.pow(loft, .55)
      if (c < .035 || c > .965) shade *= .72
    }
    // No dark band on the edge itself: the garment's UV seam wobbles across it by a few texels, and the
    // close-up cloth embossed that into a jagged ridge along every shoulder. The topstitching inside shows the seam.
    const rib = (width: number | undefined, distance: number, across: number) => {
      if (!width || distance > width) return
      shade *= .86 + .07 * (across % 2 === 0 ? 1 : -1)
      if (Math.abs(distance - width) < .004) shade *= .86
    }
    rib(fabric.rib?.neck, d.neck, px)
    rib(fabric.rib?.cuff, d.cuff, py)
    rib(fabric.rib?.hem, d.hem, px)
    // A sewn seam: a dark groove with a pale row of thread either side (denim's contrast twin needle).
    const sewn = (distance: number) => {
      if (distance < .003) shade *= .86
      else if (Math.abs(distance - .011) < .0028) shade *= ((Math.round((X + Y) / .009)) % 2 === 0 ? 1.13 : 1.02)
    }
    for (const [kind, width] of [['hem', fabric.band?.hem], ['cuff', fabric.band?.cuff]] as const) {
      if (!width || d[kind] > width + .014) continue
      sewn(Math.abs(d[kind] - width))
      if (d[kind] < .012) sewn(Math.abs(d[kind] - .0)) // the band's own folded edge
    }
    if (fabric.turnedHem) for (const kind of ['hem', ...(fabric.rib?.cuff ? [] : ['cuff'])]) {
      const dist = d[kind]
      // Tone-on-tone thread: a real hem's twin needle shows as a faint line, not a dark stripe.
      if (dist < .005) shade *= .97
      if (Math.abs(dist - .02) < .0035 || Math.abs(dist - .029) < .003) shade *= .955
    }
    if (!fabric.rib?.neck && d.neck < .006) shade *= .9
    // Baked topstitching (the close-up player garments and the crowd share these maps).
    if (!fabric.quilt) {
      // Seam topstitching is faint: at the atlas' density a full-depth dash row either side of the shoulder
      // seam read as a row of teeth in the close-up relief.
      shade *= topstitch(d.seam, .012, X, Y, .955) * topstitch(d['sleeve-top'], .012, X, Y, .955)
      for (const [kind, width] of [['hem', fabric.rib?.hem], ['cuff', fabric.rib?.cuff], ['neck', fabric.rib?.neck]] as const) {
        if (kind !== 'neck' && fabric.band?.[kind]) continue
        if (width) shade *= topstitch(d[kind], width + .008, X, Y)
        else if (kind !== 'neck') shade *= topstitch(d[kind], .018, X, Y) * topstitch(d[kind], .028, X, Y)
      }
    }
    if (panel.front) {
      const zipEnd = fabric.zip === 'full' ? panel.hemY : fabric.zip === 'quarter' ? panel.neckY + .34 : -Infinity
      if (fabric.zip && Y < zipEnd + .004) {
        if (ax < .007) shade = Math.min(shade, (py % 3 === 0 ? 70 : 100))
        else if (ax < .02) shade *= .8
        else if (Math.abs(ax - .022) < .003) shade *= .82
        if (fabric.zip === 'quarter' && Math.abs(Y - zipEnd) < .006 && ax < .03) shade *= .7
        // Puller near the collar.
        if (Y > panel.neckY && Y < panel.neckY + .05 && ax < .013) shade = 80
      }
      if (fabric.buttons === 'full') {
        // Button-through front: a placket down the centre front, buttons every .13 to the hem.
        if (ax < .03 && Y < panel.hemY) { shade *= .97; if (Math.abs(ax - .03) < .004 || ax < .0025) shade *= .8 }
        for (let by = panel.neckY + .06; by < panel.hemY - .06; by += .13) { const r = Math.hypot(X, Y - by); if (r < .013) shade = r < .008 ? 225 : 150 }
      }
      if (fabric.placket) {
        const bottom = panel.neckY + .24
        if (ax < .038 && Y < bottom) { shade *= .97; if (Math.abs(ax - .038) < .004 || Math.abs(Y - bottom) < .004) shade *= .82 }
        for (const by of [panel.neckY + .065, panel.neckY + .16]) { const r = Math.hypot(X, Y - by); if (r < .014) shade = r < .009 ? 225 : 150 }
      }
      if (fabric.pouch === 'kangaroo') {
        const top = panel.hemY - .44, bottom = panel.hemY - (fabric.rib?.hem ?? 0) - .01
        const halfTop = .2, halfBottom = .3, t = clamp((Y - top) / (bottom - top), 0, 1), halfW = halfTop + (halfBottom - halfTop) * t
        if (Y > top && Y < bottom && ax < halfW) {
          shade *= .97
          const opening = ax > halfW - .11 && Y > top + .02 && Y < bottom - .1 // slanted hand openings
          if (Math.abs(Y - top) < .005 || Math.abs(ax - halfW) < .005) shade *= .78
          if (opening && Math.abs((ax - (halfW - .11)) - (Y - top) * .35) < .006) shade *= .62
        }
      }
      if (fabric.pouch === 'split' || fabric.sidePockets) {
        const top = panel.hemY - (fabric.pouch === 'split' ? .40 : .34), length = .2
        if (fabric.flapPockets) for (const sign of [-1, 1]) {
          // A slanted flap: a parallelogram along the pocket line, sewn along its top, a button at its middle.
          const t = clamp((Y - top) / length, 0, 1), lineX = sign * (.17 + .1 * t), off = (X - lineX) * sign
          if (Y > top - .004 && Y < top + length + .004 && off > -.006 && off < .05) {
            shade *= .95
            if (off < .002 || off > .044 || Y < top + .004 || Y > top + length - .004) sewn(0)
            const r = Math.hypot(X - sign * (.22 + .03), Y - (top + length / 2)); if (r < .011) shade = r < .007 ? 215 : 140
          }
        }
        else for (const sign of [-1, 1]) {
          const x0 = sign * .17, x1 = sign * .27
          const t = clamp((Y - top) / length, 0, 1), lineX = x0 + (x1 - x0) * t
          if (Y > top && Y < top + length && Math.abs(X - lineX) < .006) shade *= .62
          else if (Y > top && Y < top + length && Math.abs(X - lineX) < .016 && (X - lineX) * sign < 0) shade *= .9
        }
      }
      if (fabric.trucker) {
        const yoke = panel.neckY + .2, band = fabric.band?.hem ?? 0, bottom = panel.hemY - band
        // Chest yoke seam, out to the armhole.
        if (ax > .034 && ax < panel.shoulderX + .03) sewn(Math.abs(Y - yoke))
        for (const sign of [-1, 1]) {
          const cx = sign * .17, dx = Math.abs(X - cx)
          // Pointed flap hanging from the yoke seam, a button at its point, the pocket bag stitched below.
          const flap = yoke + .05 + Math.max(0, .028 - dx * .4)
          if (dx < .075 && Y > yoke && Y < flap) shade *= .95
          if (dx < .075 && Y > yoke + .004) sewn(Math.abs(Y - flap))
          if (Y > yoke && Y < yoke + .05) sewn(Math.abs(dx - .075))
          const r = Math.hypot(X - cx, Y - (yoke + .058)); if (r < .012) shade = r < .0075 ? 225 : 140
          // Two seams from the flap's corners to the waistband, closing towards the hem.
          if (Y > yoke + .05 && Y < bottom) {
            const f = (Y - yoke - .05) / Math.max(.001, bottom - yoke - .05)
            sewn(Math.abs(X - sign * (.095 + .02 * f))); sewn(Math.abs(X - sign * (.245 - .045 * f)))
          }
        }
        // Waistband button, and the adjuster tabs at the side seams.
        const rb = Math.hypot(ax - .0, Y - (panel.hemY - band / 2)); if (band && rb < .013) shade = rb < .008 ? 225 : 140
      }
      if (fabric.chestPocket) for (const cx of fabric.chestPocket === 'twin' ? [-.18, .18] : [.18]) {
        const top = panel.neckY + .18, w = .1, h = .14
        if (Math.abs(X - cx) < w && Y > top && Y < top + h) { shade *= .97; if (Math.abs(Math.abs(X - cx) - w) < .005 || Math.abs(Y - top - h) < .005) shade *= .8; if (Math.abs(Y - top - .02) < .005) shade = Math.min(shade, 90) }
      }
    }
    if (fabric.umbrellaYoke && !panel.front && ax < panel.shoulderX + .03) {
      // Deepest at the centre back, rising to the armholes.
      sewn(Math.abs(Y - (panel.shoulderY + .27 - .5 * ax * ax)))
    }
    if (fabric.raglanSeams) {
      const rx = panel.neckEdge.x + (panel.underarm.x - panel.neckEdge.x) * clamp((Y - panel.neckEdge.y) / (panel.underarm.y - panel.neckEdge.y), 0, 1)
      if (Y > panel.neckEdge.y && Y < panel.underarm.y) sewn(Math.abs(ax - rx) * .8)
    }
    if (fabric.sleevePocket && panel.front && X > panel.shoulderX + .14 && X < panel.shoulderX + .3) {
      // Along the arm (which runs out along X): a narrow pocket with a zip down its length.
      const top = panel.shoulderY + .02, h = .075, inside = Y > top && Y < top + h
      if (inside) { shade *= .95; if (Math.abs(Y - top - h / 2) < .004) shade = Math.min(shade, 95) }
      if (Y > top - .004 && Y < top + h + .004 && (Math.abs(Y - top) < .004 || Math.abs(Y - top - h) < .004 || X < panel.shoulderX + .146 || X > panel.shoulderX + .294)) sewn(0)
    }
    if (fabric.trucker && !panel.front) {
      const yoke = panel.shoulderY + .2, bottom = panel.hemY - (fabric.band?.hem ?? 0)
      if (ax < panel.shoulderX + .03) sewn(Math.abs(Y - yoke))
      if (Y > yoke && Y < bottom) { const f = (Y - yoke) / Math.max(.001, bottom - yoke); sewn(Math.abs(ax - (.2 - .05 * f))) }
    }
    // Contrast details: alpha mask for the separate 'trim' overlay mesh.
    let trim = 0
    if (fabric.trim?.sleeveStripes && sleeveZone) {
      const dt = d['sleeve-top']
      if ((dt > .012 && dt < .034) || (dt > .05 && dt < .072)) trim = 1
    }
    // True sleeve cloth: outside the shoulder and not the torso below the armpit (wide
    // hems reach past the shoulder line). New trims use this; older ones keep sleeveZone.
    const sideX = panel.underarm.x + (panel.hem.x - panel.underarm.x) * clamp((Y - panel.underarm.y) / (panel.hem.y - panel.underarm.y), 0, 1)
    const inSleeve = sleeveZone && !(Y > panel.underarm.y && ax < sideX + .01)
    const t = fabric.trim, zipGap = panel.front && fabric.zip === 'full' && ax < .024
    if (t?.chestBand) {
      const top = panel.neckY + .2, bottom = top + .11
      if (Y > top && Y < bottom && ax < panel.shoulderX + .02 && !zipGap) trim = 1
    }
    if (t?.hoop) {
      // Measured from the shoulder (same on front and back). Arms hang down, so on the
      // sleeves the same drop is a distance along the arm: a ring, not a stripe along it.
      const top = panel.shoulderY + .3, bottom = top + .11
      if (!inSleeve && Y > top && Y < bottom && !zipGap) trim = 1
      // The arm hangs from the deltoid, ~.12 inside the shoulder point: start the ring that much sooner.
      const alongArm = ax - panel.shoulderX + .12
      if (inSleeve && alongArm > top - panel.shoulderY && alongArm < bottom - panel.shoulderY) trim = 1
    }
    // Raglan line: from the neckline edge to the underarm.
    const raglanX = panel.neckEdge.x + (panel.underarm.x - panel.neckEdge.x) * clamp((Y - panel.neckEdge.y) / (panel.underarm.y - panel.neckEdge.y), 0, 1)
    if (t?.sleevePanels && inSleeve) trim = 1
    if (t?.raglan && (inSleeve || (ax > raglanX && Y < panel.underarm.y + .02))) trim = 1
    if (t?.yoke && Y < panel.shoulderY + t.yoke && !inSleeve && !zipGap) trim = 1
    if (t?.piping && (d['sleeve-top'] < .016 || d.shoulder < .016) && Math.min(d['sleeve-top'], d.shoulder) > .005 && d.cuff > .03) trim = 1
    if (t?.sidePanels && ((d.side < .07 && !inSleeve) || (d.underarm < .05 && inSleeve)) && d.hem > (fabric.rib?.hem ?? 0) && d.cuff > (fabric.rib?.cuff ?? 0)) trim = 1
    if (t?.hemBand && d.hem > (fabric.rib?.hem ?? 0) + .01 && d.hem < (fabric.rib?.hem ?? 0) + .01 + t.hemBand && !zipGap) trim = 1
    if (t?.diagonal && !zipGap && ((!inSleeve && (Y - panel.neckY) - (panel.front ? X : -X) * .55 < .26) || (inSleeve && (panel.front ? X : -X) < 0))) trim = 1
    if (t?.bowling && panel.front && !inSleeve && ax > .1 && ax < .17 && Y > panel.neckY - .02 && d.hem > .03 && d.seam > .006) trim = 1
    if (t?.hoops && !zipGap && d.hem > .02 && d.cuff > (fabric.rib?.cuff ?? 0)) {
      // Measured down from the shoulder; on the hanging arm, along it (see hoop above).
      const drop = inSleeve ? ax - panel.shoulderX + .12 : Y - panel.shoulderY
      if (drop > .04 && Math.floor((drop - .04) / t.hoops) % 2 === 0) trim = 1
    }
    if (t?.sash && !inSleeve) {
      // Left shoulder (wearer's) to right hip, mirrored on the back so it meets at the sides.
      const s = panel.front ? X : -X, along = (Y - panel.neckY) * .62 + s * .78
      if (Math.abs(along - .32) < t.sash / 2 && d.hem > .015) trim = 1
    }
    if (t?.sleeveBand && inSleeve && d.cuff > .012 && d.cuff < .012 + t.sleeveBand) trim = 1
    if (trim) trimRaster[py * size + px] = 255
    return shade
  }
  const map = greyTexture(`${name}-fabric`, size, size, shadeAt)
  const hasTrim = trimRaster.some(v => v)
  if (!hasTrim) return { map }
  const trimMap = greyTexture(`${name}-trim`, size, size, (x, y) => 246 + (hash(x >> 1, y >> 1) - .5) * 3, (x, y) => trimRaster[y * size + x])
  const mask = (u: number, v: number) => trimRaster[clamp(Math.floor(v * size), 0, size - 1) * size + clamp(Math.floor(u * size), 0, size - 1)] / 255
  return { map, trim: { map: trimMap, mask } }
}

const TROUSER_PANELS = ['negative-front', 'positive-front', 'negative-back', 'positive-back']

export type TrouserFabricResult = { map: THREE.DataTexture; trim?: { map: THREE.DataTexture; mask: (u: number, v: number) => number }; pockets?: { map: THREE.DataTexture; mask: (u: number, v: number) => number } }

/** Four leg panels side by side (128×512 each) in a 512² atlas. */
export function paintTrouserFabric(geometry: THREE.BufferGeometry, panels: Record<string, PatternPanel>, fabric: TrouserFabric, name: string): TrouserFabricResult {
  const ranges = geometry.userData.panelVertexRanges as Range[] | undefined, uv = geometry.getAttribute('uv')
  if (!ranges || ranges.length !== 4) throw new Error('NPC trouser painter needs four panel ranges')
  if (geometry.userData.fabricAtlas) throw new Error('Trouser atlas already packed')
  const size = 512, tile = 128
  for (const range of ranges) {
    const slot = TROUSER_PANELS.indexOf(range.panelId); if (slot < 0) throw new Error(`Unknown trouser panel ${range.panelId}`)
    for (let i = range.start; i < range.start + range.count; i++) uv.setXY(i, (slot * tile + 1 + uv.getX(i) * (tile - 2)) / size, (1 + uv.getY(i) * (size - 2)) / size)
  }
  uv.needsUpdate = true; geometry.userData.fabricAtlas = 'npc-trousers'
  const info = TROUSER_PANELS.map(id => {
    const panel = panels[id]; if (!panel) throw new Error(`Missing trouser panel ${id}`)
    const polys = panelPolylines(panel, edge => edge === 'waist' ? 'waist' : edge === 'hem' ? 'hem' : edge.startsWith('outer') ? 'outer' : edge.startsWith('inner') ? 'inner' : 'rise')
    const bounds = panelBounds(panel), point = (key: string) => ({ x: panel.points[key].x * .004, y: panel.points[key].y * .004 })
    // Pattern points are stored with y down; the painter measures height up from the floor.
    const up = (key: string) => { const p = point(key); return { x: p.x, y: -p.y } }
    return { id, polys, bounds, front: id.endsWith('front'), sign: id.startsWith('negative') ? -1 : 1, waistInner: point('waist-inner'), waistOuter: point('waist-outer'), hip: up('hip'), crotch: up('crotch'), riseTop: point('rise'),
      kneeOuter: up('outer-knee'), kneeInner: up('inner-knee'), hemOuter: up('hem-outer'), hemInner: up('hem-inner') }
  })
  const trimRaster = new Uint8Array(size * size), trimShade = new Uint8Array(size * size), pocketRaster = new Uint8Array(size * size), pocketShade = new Uint8Array(size * size)
  const shadeAt = (px: number, py: number) => {
    const slot = Math.min(3, Math.floor(px / tile)), panel = info[slot]
    const u = clamp((px - slot * tile - 1 + .5) / (tile - 2), 0, 1), v = clamp((py - 1 + .5) / (size - 2), 0, 1)
    const X = panel.bounds.minX + u * panel.bounds.width, Y = panel.bounds.minY + v * panel.bounds.height
    const height = -Y // native height above the floor
    let shade = baseShade(fabric.base, px, py)
    const d: Record<string, number> = { waist: Infinity, hem: Infinity, outer: Infinity, inner: Infinity, rise: Infinity }
    for (const poly of panel.polys) d[poly.kind] = Math.min(d[poly.kind], polyDistance(X, Y, poly))
    const outward = (X - panel.waistInner.x) * panel.sign // grows toward the outer seam
    if (fabric.fade) {
      // Worn lighter thighs/knees on the front, darker seams and crotch.
      const centreX = panel.waistInner.x + panel.sign * .2
      const thigh = Math.exp(-(((X - centreX) / .14) ** 2) - (((height - 1.25) / .3) ** 2))
      const knee = Math.exp(-(((X - centreX) / .13) ** 2) - (((height - .9) / .12) ** 2))
      shade *= 1 + (panel.front ? .13 : .07) * thigh + (panel.front ? .07 : .03) * knee
      if (Math.min(d.outer, d.inner, d.rise) < .03) shade *= .93
      if (panel.front && height > 1.3 && height < 1.5 && outward < .2) for (let k = 0; k < 3; k++) if (Math.abs((height - 1.34 - k * .045) - (outward - .02) * .35) < .004 && outward > .03) shade *= 1.1
    }
    if (d.outer < .004 || d.inner < .004 || d.rise < .004) shade *= .86
    // Baked topstitching beside the leg seams and the rise (denim keeps its own twin needle below).
    if (fabric.base !== 'denim') shade *= topstitch(d.outer, .012, X, Y) * topstitch(d.inner, .012, X, Y) * topstitch(d.rise, .012, X, Y)
    if (fabric.base === 'denim' && (Math.abs(d.outer - .009) < .0025 || Math.abs(d.inner - .009) < .0025)) shade *= .84
    // Waistband.
    const band = fabric.elasticWaist ? .07 : .05
    if (d.waist < band) {
      shade *= fabric.elasticWaist ? (.9 + .06 * (px % 2 ? 1 : -1)) : .96
      if (Math.abs(d.waist - band) < .004) shade *= .84
      shade *= topstitch(d.waist, band + .008, X, Y)
      if (!fabric.elasticWaist) for (const f of [.18, .78]) { const lx = panel.waistInner.x + (panel.waistOuter.x - panel.waistInner.x) * f; if (Math.abs(X - lx) < .012 && d.waist < band + .012) shade *= Math.abs(Math.abs(X - lx) - .012) < .004 ? .75 : .97 }
    }
    if (fabric.crease && d.waist > band + .03 && d.hem > .01) {
      // The pressed crease: midway between the seams, a bright fold with a soft shadow beside it.
      const along = (a: { x: number; y: number }, b: { x: number; y: number }, ky: number) => a.x + (b.x - a.x) * (a.y - ky) / (a.y - b.y)
      const outerX = (ky: number) => ky > panel.kneeOuter.y ? along(panel.hip, panel.kneeOuter, ky) : along(panel.kneeOuter, panel.hemOuter, ky)
      const innerX = (ky: number) => ky > panel.kneeInner.y ? along(panel.crotch, panel.kneeInner, ky) : along(panel.kneeInner, panel.hemInner, ky)
      if (height < 1.62) {
        const off = Math.abs(X - (outerX(height) + innerX(height)) / 2)
        if (off < .003) shade *= 1.07; else if (off < .009) shade *= .95
      }
    }
    // Hem.
    if (fabric.turnUp) {
      if (d.hem < fabric.turnUp) { shade *= .97; if (Math.abs(d.hem - fabric.turnUp) < .004) shade *= .78 }
    } else if (fabric.cuffRib) {
      if (d.hem < fabric.cuffRib) { shade *= .85 + .07 * (px % 2 ? 1 : -1); if (Math.abs(d.hem - fabric.cuffRib) < .004) shade *= .82 }
      shade *= topstitch(d.hem, fabric.cuffRib + .008, X, Y)
    } else {
      if (d.hem < .005) shade *= .9
      if (Math.abs(d.hem - .022) < .003 || Math.abs(d.hem - .03) < .0025) shade *= .84
    }
    if (!fabric.elasticWaist && panel.front) {
      // Slanted front pocket and fly stitch.
      const a = { x: panel.waistInner.x + (panel.waistOuter.x - panel.waistInner.x) * .62, y: panel.waistOuter.y + .05 }, b = { x: panel.waistInner.x + (panel.hip.x - panel.waistInner.x) * .9, y: panel.waistOuter.y + .2 }
      if (segmentDistance(X, Y, a, b) < .004) shade *= .74
      if (Math.abs(d.rise - .035) < .003 && height > 1.62) shade *= .82
    }
    if (!fabric.elasticWaist && !panel.front && fabric.base === 'denim') {
      // Yoke and patch pocket on the seat.
      if (Math.abs(height - (1.88 - outward * .25)) < .004) shade *= .82
      const cx = panel.waistInner.x + panel.sign * .19, top = 1.8, bottom = 1.58
      const halfW = .1 - (top - height) * .1
      if (height < top && height > bottom - .03 * (1 - Math.abs(X - cx) / .1) && Math.abs(X - cx) < halfW) {
        shade *= .97
        if (Math.abs(Math.abs(X - cx) - halfW) < .005 || Math.abs(height - top) < .005) shade *= .78
      }
    }
    const legRun = d.waist > band && d.hem > (fabric.cuffRib ?? 0)
    const stripe = fabric.sidePanel ? .075 : fabric.sideStripe || fabric.poppers ? .03 : fabric.piping ? .016 : 0
    if (legRun && d.outer < stripe) trimRaster[py * size + px] = 255
    if (legRun && fabric.twinStripe && ((d.outer > .004 && d.outer < .022) || (d.outer > .036 && d.outer < .054))) trimRaster[py * size + px] = 255
    if (fabric.poppers && legRun && d.outer < .03) {
      // Press studs every 9 cm down the stripe.
      const k = ((height - .2) / .09) % 1, r = Math.hypot((k < .5 ? k : k - 1) * .09, d.outer - .015)
      if (r < .009) trimShade[py * size + px] = r < .005 ? 205 : 120
    }
    if (fabric.zipAnkle && height < .2 + (fabric.cuffRib ?? 0) + .2 && d.hem > (fabric.cuffRib ?? 0)) {
      if (d.outer < .006) shade = Math.min(shade, (py % 3 === 0 ? 70 : 100))
      else if (d.outer < .016) shade *= .82
    }
    if (fabric.cargoPockets && d.outer < .14 && height > .92 && height < 1.3) {
      pocketRaster[py * size + px] = 255
      let p = baseShade('twill', px, py) * .985
      if (height > 1.22) p *= .94 // flap
      if (Math.abs(height - 1.22) < .005 || d.outer > .132 || height < .925 || height > 1.293) p *= .72
      if (Math.abs(d.outer - .07) < .004 && height < 1.22) p *= .88 // bellows pleat
      pocketShade[py * size + px] = clamp(Math.round(p), 0, 255)
    }
    return shade
  }
  const map = greyTexture(`${name}-fabric`, size, size, shadeAt)
  const sampler = (raster: Uint8Array) => (u: number, v: number) => raster[clamp(Math.floor(v * size), 0, size - 1) * size + clamp(Math.floor(u * size), 0, size - 1)] / 255
  const result: TrouserFabricResult = { map }
  if (trimRaster.some(Boolean)) result.trim = { map: greyTexture(`${name}-trim`, size, size, (x, y) => trimShade[y * size + x] || 246 + (hash(x, y >> 1) - .5) * 3, (x, y) => trimRaster[y * size + x]), mask: sampler(trimRaster) }
  if (pocketRaster.some(Boolean)) result.pockets = { map: greyTexture(`${name}-pockets`, size, size, (x, y) => pocketShade[y * size + x], (x, y) => pocketRaster[y * size + x]), mask: sampler(pocketRaster) }
  return result
}

/** Collar maps: u runs around the neck, v from the sewn neckline (0) to the edge (1). */
export function paintCollar(spec: CollarSpec, name: string, tipping = false) {
  return greyTexture(`${name}-collar`, 256, 64, (x, y) => {
    const v = y / 63
    let shade = spec.texture === 'fleece' ? baseShade('polar', x, y) : spec.texture === 'quilt' ? 236 : 242
    if (spec.texture === 'rib') shade *= .9 + .07 * (x % 2 ? 1 : -1)
    if (spec.texture === 'quilt') { const c = (v * 2) % 1; shade *= .68 + .32 * Math.pow(Math.sin(Math.PI * c), .55) }
    if (spec.texture === 'plain' && (Math.abs(v - .9) < .02 || Math.abs(v - .15) < .02)) shade *= .82
    if (v > .97 || v < .03) shade *= .85
    if (tipping && (Math.abs(v - .84) < .025 || Math.abs(v - .93) < .02)) shade *= .62
    return shade
  })
}

/** Dress-shoe uppers (npcDressShoes): v = heel (0) to toe (1) along the last, side = |u-.5| from the
 * centre line out to the welt (.5 at the ball). Polished leather with seams drawn as a fine dark groove
 * beside a light catch-light, as they read on the reference photos. */
function dressUpperTone(style: 'derby' | 'loafer', x: number, y: number) {
  const u = (x + .5) / 256, v = (y + .5) / 256, side = Math.abs(u - .5)
  let tone = 244
  // A seam line at signed distance d (in texture units): groove then a highlight.
  const seam = (d: number, stitches = true) => {
    if (Math.abs(d) < .0045) return 150
    if (d > .0045 && d < .009) return 252
    if (stitches && d < -.0065 && d > -.011 && (x + y) % 4 < 2) return 196
    return 0
  }
  const put = (t: number) => { if (t) tone = t }
  if (style === 'derby') {
    // Cap toe: straight across the top at .82, running back down the sides to the welt.
    const cap = .815 - side * side * .45
    put(seam(v - cap))
    if (v > cap + .014 && v < cap + .024 && (x % 5 < 2) && (y % 5 < 2)) tone = 168 // punched medallion line
    // Quarters (open lacing): their front edge leaves the facing at v=.6 and curves back to the welt at v=.47.
    const quarterEdge = .6 - Math.min(1, Math.max(0, (side - .07) / .4)) ** 1.4 * .13
    if (side > .07) put(seam(quarterEdge - v))
    // Facings either side of a darker tongue, five pairs of eyelets, laces crossing straight across.
    if (side < .085 && v > .36 && v < .6) tone = 232
    if (side < .03 && v > .34 && v < .6) tone = 205 // tongue between the facings
    if (Math.abs(side - .085) < .006 && v > .36 && v < .6) tone = 140
    for (let i = 0; i < 5; i++) {
      const row = .385 + i * .05
      if (Math.abs(side - .058) < .012 && Math.abs(v - row) < .012) tone = 80 // eyelet
      if (side < .058 && Math.abs(v - row) < .008) tone = 70 // lace bar
    }
  } else {
    // Penny loafer: the moccasin apron (a U on top of the vamp, raised hand-stitched seam)...
    const apron = Math.hypot(side / .3, Math.max(0, v - .62) / .25)
    if (v > .47) put(seam(apron - 1, false))
    if (v > .47 && Math.abs(apron - 1) < .012 && (x + y) % 3 === 0) tone = 205 // stitch beading
    // ...the saddle strap across the throat with its slot...
    if (side < .33 && v > .47 && v < .545) { tone *= .9; if (Math.abs(v - .47) < .004 || Math.abs(v - .545) < .004) tone = 150 }
    if (side < .1 && Math.abs(v - .505 - side * side * 1.5) < .008) tone = 70
  }
  // Polished toe and heel: brighter where the leather is burnished.
  if (v > .86) tone = Math.min(255, tone + (v - .86) * 40)
  return tone
}

/** Footwear: uppers use the plan-view UVs (u lateral, v heel→toe); soles use cylindrical UVs
 * (u around the foot from the outside, heel at u≈.75; v up the sole). */
export function paintShoe(style: ShoeStyle, name: string) {
  const suede = style === 'skate' || style === 'chunkyskate' || style === 'terrace' || style === 'boot'
  const sporty = style === 'runner' || style === 'bubble' || style === 'trail' || style === 'tech'
  const tall = style === 'hightop' || style === 'basketball' || style === 'boot'
  const dress = style === 'derby' || style === 'loafer'
  const upper = greyTexture(`${name}-upper`, dress ? 256 : 128, dress ? 256 : 128, (x, y) => {
    if (dress) return dressUpperTone(style as 'derby' | 'loafer', x, y)
    const u = (x + .5) / 128, v = (y + .5) / 128, side = Math.abs(u - .5)
    let tone = suede ? 228 + (hash(x >> 1, y >> 1) - .5) * (style === 'boot' ? 16 : 10)
      : style === 'runner' || style === 'bubble' ? 236 + ((x + y) % 4 === 0 ? -14 : 0)
      : style === 'tech' ? 238 + (y % 3 === 0 ? -10 : 0)
      : style === 'plimsoll' ? 240 + (((x + y) % 2) ? 3 : -3)
      : 249
    {
      const laceStart = tall ? .3 : .38
      if (side < .17 && v > laceStart && v < .76) tone = suede ? 214 : 222
      if (side > .15 && side < .18 && v > laceStart + .02 && v < .75) tone = 180
      const rows = tall ? [.36, .44, .52, .6, .68] : style === 'plimsoll' ? [.5, .58, .66] : [.46, .54, .62, .7]
      for (const row of rows) if (side < .15 && (Math.abs(v - row - (u - .5) * .2) < .009 || Math.abs(v - row + (u - .5) * .2) < .009)) tone = 128
    }
    if (Math.abs(v - (.84 - side * side * .3)) < .009) tone = 184 // toe cap seam
    if (style === 'classic' || tall || style === 'court') { if (v > .86 && (x % 5 === 0) && (y % 5 === 0)) tone = 200 }
    if (sporty) {
      // Abstract layered overlays: two wavy bands on each side (no brand forms).
      for (const k of [0, 1]) if (side > .22 && Math.abs(v - (.35 + k * .2) - Math.sin(side * 18) * .03) < .025) tone = k ? 205 : 175
      if (v < .16) tone = 160 // heel counter
      if (style === 'trail' && v > .86) tone = 150 // rubber toe bumper
    }
    if ((style === 'skate' || style === 'chunkyskate') && side > .25 && Math.abs(v - .52) < .012) tone = 190 // side stitch line
    if ((style === 'classic' || style === 'court') && side > .26 && Math.abs(v - .38 - side * .3) < .006) tone = 196 // overlay stitch
    if (style === 'court' && side > .3 && v > .3 && v < .62 && (x % 4 === 0) && (y % 4 === 0)) tone = 170 // perforated side panel
    if (style === 'terrace' && v > .78) tone *= .93 // suede toe overlay
    if (style === 'terrace' && side > .27 && Math.abs(v - .55) < .1 && Math.abs(v - .55) > .085) tone = 170 // side panel stitch
    if (style === 'basketball' && side > .25 && Math.abs(v - .5) < .14) tone *= .9 // ankle side panel
    if (style === 'boot' && Math.abs(v - .8) < .008) tone = 160 // moc toe stitch
    if (style === 'plimsoll' && v > .9) tone = 236 // rubber toe cap
    if (v < .14 && !sporty) tone = Math.min(tone, 214) // heel tab
    return tone
  })
  const sole = greyTexture(`${name}-sole`, 128, 32, (x, y) => {
    const u = (x + .5) / 128, v = (y + .5) / 32
    let tone = 246
    if (dress) {
      // A dark leather sole with the welt stitched round its top edge.
      tone = v > .62 ? 150 : 112
      if (Math.abs(v - .78) < .05 && x % 3 !== 0) tone = 190
      return tone
    }
    if (v < .22) tone = sporty ? 120 : style === 'boot' ? 110 : 165 // tread band
    if (style === 'trail' || style === 'boot') { if (v < .35 && (x % 6 < 2)) tone = 95 } // lugs
    if (Math.abs(v - .22) < .03) tone = 140
    if ((style === 'runner' || style === 'trail') && v > .45 && v < .7) tone = 205 // two-tone midsole
    if (style === 'bubble' && v > .3 && v < .78) {
      // Visible air windows each side of the heel (dark with a highlight edge).
      for (const c of [.63, .87]) { const d = Math.abs(u - c); if (d < .07) tone = d > .062 ? 230 : v > .68 ? 200 : 70 + (v - .3) * 120 }
    }
    if (style === 'tech' && v > .35 && Math.abs(((u * 12) % 1) - .5) < .06) tone = 200 // sculpted midsole lines
    if (!sporty && style !== 'boot' && Math.abs(v - .62) < .035 && x % 3 !== 0) tone = 190 // stitch line
    if (style === 'plimsoll' && Math.abs(v - .7) < .06) tone = 150 // foxing stripe
    if (v > .93) tone = 225
    return tone
  })
  return { upper, sole }
}

/**
 * Trainers on a last (npcDressShoes.buildTrainer). Upper: v = heel (0) to toe (1); u unwraps the section by
 * arc length, .5 on the top centre line and 0/1 where it meets the sole, so `s` = |u-.5|·2 runs 0 (top) to
 * 1 (sole). Panels follow each style's reference photo; no brand marks (no stripes-in-threes, no swooshes,
 * no side waves): overlays are generic seams, stitching, perforations, mesh and suede.
 * Sole: u = heel (0) to toe (1), v = bottom (0) to the top lip (1).
 */
export function paintTrainer(style: TrainerStyle, name: string) {
  const T = trainerThroat(style)
  const suede = style === 'skate' || style === 'chunkyskate' || style === 'terrace' || style === 'boot'
  const mesh = style === 'runner' || style === 'bubble' || style === 'trail'
  const leather = style === 'court' || style === 'classic' || style === 'basketball'
  const canvas = style === 'plimsoll' || style === 'hightop'
  const { end: laceEnd, rows: laceRows } = trainerLaces(style)
  const upper = greyTexture(`${name}-upper`, 256, 256, (x, y) => {
    const u = (x + .5) / 256, v = (y + .5) / 256, s = Math.abs(u - .5) * 2
    // Base material.
    let tone = suede ? 226 + (hash(x >> 1, y >> 1) - .5) * 12
      : mesh ? 232 + (((x >> 1) + (y >> 1)) % 3 === 0 ? -18 : 0)
      : style === 'tech' ? 236 + (y % 4 < 2 ? -9 : 0) + (hash(x, y >> 2) - .5) * 4
      : canvas ? 238 + ((x + y) % 2 ? 4 : -4) + (y % 3 === 0 ? -3 : 0)
      : 247 + (hash(x >> 2, y >> 2) - .5) * 3
    const seam = (d: number, w = .005) => Math.abs(d) < w
    const stitch = (d: number, off = .012) => Math.abs(d - off) < .0035 && (x + y) % 5 < 3
    const overlay = (inside: boolean, edge: number, shade: number) => {
      if (!inside) return
      tone = mesh || style === 'tech' ? 240 + (hash(x >> 2, y >> 2) - .5) * 4 : tone * shade
      if (seam(edge)) tone = 160; else if (stitch(edge)) tone = 196
    }
    // Overlays by style (inside test, signed distance to the edge).
    if (style === 'court') {
      // Heel tab, plain toe with a faint overlay seam, three rows of perforations along the quarter.
      overlay(v < .1 && s < .6, v - .1, .9)
      if (seam(v - (.8 - s * s * .14))) tone = 182
      // Three rows of punched holes running from the eyestay down and back toward the heel.
      const d = (v - (T + .02)) + (s - .36) * .42
      for (const row of [-.05, -.1, -.15]) if (Math.abs(d - row) < .008 && s > .4 && s < .8 && ((s / .065) % 1) < .22) tone = 120
    }
    if (style === 'classic') {
      // Toe cap with perforations, mudguard round the lower edge, heel counter overlay, eyestay.
      overlay(v > .8 - s * s * .16, v - (.8 - s * s * .16), .985)
      if (v > .84 - s * s * .16 + .02 && s < .4 && x % 6 < 2 && y % 6 < 2) tone = 170
      overlay(s > .74 && v > .22, s - .74, .985)
      overlay(v < .24 - (1 - s) * .06 && s > .3, v - (.24 - (1 - s) * .06), .985)
    }
    if (style === 'terrace') {
      // T-toe: a suede cap round the toe and a strip up the vamp to the laces; heel tab; a stitched side flash.
      const cap = .8 - s * s * .1
      overlay(v > cap || (s < .07 && v > laceEnd - .02), Math.min(Math.abs(v - cap), s < .07 ? Math.abs(s - .07) : 1), .9)
      overlay(v < .085 && s < .7, v - .085, .86)
      const d = (v - .5) + (s - .55) * .55
      if (s > .35 && s < .82 && (seam(d - .03, .004) || seam(d + .03, .004))) tone = 176
      if (s > .35 && s < .82 && (stitch(d - .03, .01) || stitch(d + .03, -.01))) tone = 205
    }
    if (style === 'skate' || style === 'chunkyskate') {
      // Toe cap, eyestay, a heel counter and a long quarter panel with a stitched seam along it.
      overlay(v > .76 - s * s * .12, v - (.76 - s * s * .12), .93)
      overlay(v < .2 && s > .25, v - .2, .93)
      if (s > .3 && seam(s - .58, .004) && v > .18 && v < .74) tone = 178
      if (s > .3 && stitch(s - .58, .014) && v > .18 && v < .74) tone = 200
      if (style === 'chunkyskate' && s > .3 && v > .2 && v < .58 && s < .58) tone *= .95 // padded side panel
    }
    if (style === 'plimsoll') {
      if (seam(v - (.86 - s * s * .08), .004)) tone = 190 // toe seam
      if (seam(v - .1, .004) && s > .2) tone = 190 // back seam tape
    }
    if (mesh) {
      // Synthetic overlays over the mesh (as on the reference runners): toe cap, a mudguard round the
      // bottom edge, a heel counter, the eyestays, and one swept panel along the quarter.
      overlay(v > .87 - s * s * .12 && s < .7, v - (.87 - s * s * .12), .97)
      overlay(s > .78, s - .78, .97)
      overlay(v < .26 - (1 - s) * .05 && s > .25, v - (.26 - (1 - s) * .05), .97)
      const sweep = (s - .55) - (v - .5) * .35
      overlay(v > .3 && v < .72 && Math.abs(sweep) < .09, Math.abs(sweep) - .09, .97)
      if (style === 'trail' && v > .9) tone = 150 // rubber toe bumper
      if (style === 'trail' && s > .5 && v > .3 && v < .8 && ((v * 14) % 1) < .12) tone = 180 // cage straps
    }
    if (style === 'hightop') {
      if (seam(v - (.86 - s * s * .08), .004)) tone = 190 // toe seam behind the rubber cap
      if (seam(v - .06, .004) && s > .2) tone = 190 // back stay
      for (const row of [.3, .36]) if (s > .45 && Math.abs(v - row) < .01 && Math.abs(s - .62) < .02) tone = 120 // side vents
    }
    if (style === 'basketball') {
      // Perforated toe overlay, mudguard, heel counter and a collar panel; eyestay running up the shaft.
      overlay(v > .8 - s * s * .12, v - (.8 - s * s * .12), .97)
      if (v > .84 - s * s * .12 && s < .35 && x % 6 < 2 && y % 6 < 2) tone = 150
      overlay(s > .72 && v > .3, s - .72, .97)
      overlay(v < .3 && s > .35 && s < .85, Math.min(v - .3, .35 - s), .93)
    }
    if (style === 'boot') {
      // Nubuck with twin-stitched seams: toe, vamp and a quarter seam across the side.
      for (const off of [0, .016]) {
        if (stitch(v - (.8 - s * s * .1) + off, 0)) tone = 190
        if (s > .4 && v > .08 && v < .62 && stitch(s - .62 + off, 0)) tone = 190
        if (v < .26 && s > .3 && stitch(v - .26 + off, 0)) tone = 190
      }
      if (seam(v - (.8 - s * s * .1), .004)) tone *= .8
    }
    if (style === 'tech') overlay(v < .16 && s > .25, v - .16, 1)
    // Laces, tongue and eyestays over the throat (the facing spans the top of the vamp, as on the photos).
    if (v > T - .01 && v < laceEnd) {
      const taper = 1 - Math.max(0, (v - laceEnd + .08) / .08) * .35 // the facings close in toward the vamp
      const eye = .3 * taper, face = .36 * taper
      if (s < face && s > eye - .04) tone *= .95
      if (seam(s - face, .005)) tone = 150; else if (stitch(face - s, .014)) tone = 196
      if (s < eye - .05) tone = suede ? 212 : style === 'plimsoll' ? 230 : 220 // tongue showing between the laces
      for (let i = 0; i < laceRows; i++) {
        const row = T + .025 + i * (laceEnd - T - .05) / (laceRows - 1)
        const dv = Math.abs(v - row)
        if (Math.hypot((s - eye) * .7, dv) < .012) tone = Math.hypot((s - eye) * .7, dv) < .007 ? 60 : 200 // eyelet
        else if (s < eye && dv < .013) tone = dv < .009 ? 250 - (dv / .009) ** 2 * 30 : 105 // lace: rounded bar with a shadow
      }
    }
    if (v < .02) tone *= .9
    return Math.max(0, Math.min(255, tone))
  })
  const sole = greyTexture(`${name}-sole`, 256, 64, (x, y) => {
    const u = (x + .5) / 256, v = (y + .5) / 64
    let tone = 246
    const gum = style === 'terrace'
    if (gum) tone = 236 + (hash(x >> 1, y) - .5) * 8
    if (v < .1) tone = mesh || style === 'tech' ? 120 : gum ? 190 : 160 // tread
    if (Math.abs(v - .1) < .02) tone *= .8
    if (style === 'trail') { if (v < .3 && (x % 10 < 4)) tone = 100; if (v > .5 && v < .62) tone = 200 }
    if (style === 'runner') { if (v > .38 && v < .62) tone = 205; if (Math.abs(v - .62) < .02) tone = 170 }
    if (style === 'bubble') {
      // An air window in the heel each side: dark through the clear unit, a bright rim.
      const wu = Math.abs(u - .17) / .11, wv = Math.abs(v - .52) / .22
      if (wu < 1 && wv < 1) tone = (wu > .88 || wv > .82) ? 236 : 70 + (1 - wv) * 50
      if (v > .78 && v < .84) tone = 205
    }
    if (style === 'tech' && v > .25 && Math.abs(((u * 18 + v * 2) % 1) - .5) < .05) tone = 205 // sculpted lines
    if (leather && Math.abs(v - .62) < .03 && x % 4 !== 0) tone = 186 // cupsole stitching
    if (style === 'classic' && v > .22 && v < .5 && Math.abs(((u * 40) % 1) - .5) < .08) tone = 228 // sidewall ribs
    if ((style === 'skate' || style === 'chunkyskate' || style === 'plimsoll') && Math.abs(v - .72) < .045) tone = 150 // foxing stripe
    if (style === 'plimsoll' && u > .9 && v > .35 && (x + (y >> 1)) % 4 < 2) tone = 225 // rubber toe cap texture
    if (gum && v < .45 && ((x + y * 2) % 6 < 2)) tone *= .9 // herringbone hint
    if (style === 'boot') { if (v < .35 && (x % 8 < 3)) tone = 110; if (Math.abs(v - .7) < .04 && x % 3 !== 0) tone = 186 } // lugs, welt stitch
    if (style === 'hightop' && Math.abs(v - .72) < .045) tone = 150 // foxing stripe
    if (style === 'hightop' && u > .9 && v > .35 && (x + (y >> 1)) % 4 < 2) tone = 225 // rubber toe cap

    if (v > .93) tone = Math.min(tone, 232)
    return tone
  })
  return { upper, sole }
}

/** Hats: u runs around the head (front centre at u=0/1), v∈[0,.7] crown from the
 * lower edge to the top, v∈[.72,1] brim (or pompom) from the crown outward. */
export function paintHat(kind: HatSpec['kind'], name: string) {
  const knit = kind === 'beanie' || kind === 'bobble'
  return greyTexture(`${name}-fabric`, 256, 256, (x, y) => {
    const u = (x + .5) / 256, v = (y + .5) / 256
    if (knit) {
      if (v > .71) return 228 + (hash(x >> 1, y >> 1) - .5) * 40 // pompom yarn
      let tone = 236 * (.9 + .08 * (x % 3 === 0 ? -1 : 1))
      if (v < .2) tone *= .96 // turned cuff
      if (Math.abs(v - .2) < .01) tone *= .8
      if (v > .64) tone *= .94
      return tone
    }
    // Peaked hats share six-panel construction (a camp cap has five); the peak sits at u=.5 when reversed.
    const peaked = kind !== 'bucket' && kind !== 'bell'
    const back = kind === 'reversed' ? 0 : .5
    if (kind === 'visor' && v < .7) {
      // Visor band: plain twill, stitched along both edges, an elastic strip at the back.
      let tone = baseShade('twill', x, y)
      if (Math.abs(v - .012) < .008 || Math.abs(v - .16) < .008) tone *= .84
      if (Math.abs(u - .5) < .08) tone *= .9
      return tone
    }
    if (v < .7) {
      let tone = baseShade(kind === 'bell' ? 'fleece' : 'twill', x, y)
      const panels = kind === 'camp' ? 5 : peaked ? 6 : 4
      if (Math.abs(((u * panels) % 1) - .5) > .49 || ((u * panels) % 1) < .012) tone *= .78 // panel seams
      if (Math.abs(v - .05) < .012) tone *= .86 // edge stitch
      if (peaked && kind !== 'visor' && Math.abs(v - .42) < .02 && Math.abs(((u * panels) % 1) - .5) < .05 && Math.abs(u - back) > .12 && Math.abs(u - back - 1) > .12 && Math.abs(u - back + 1) > .12) tone *= .7 // eyelets
      if (kind === 'trucker' && Math.abs(u - back) < .3 && v > .07) tone *= ((x >> 1) + (y >> 1)) % 3 === 0 ? .55 : .93 // mesh back
      if (peaked && Math.abs(u - back) < .04 && v < .12) tone *= .8 // back strap
      if (kind === 'bucket' && (Math.abs(v - .55) < .01 || Math.abs(v - .6) < .01)) tone *= .82
      if (kind === 'bell' && v < .12) tone *= .9 // band
      if (v > .67) tone *= .85 // button / crown top
      return tone
    }
    let tone = baseShade(kind === 'bell' ? 'fleece' : 'twill', x, y) * .98
    const r = (v - .72) / .28
    const rows = kind === 'bucket' ? [.12, .26, .4, .54, .68, .82] : kind === 'bell' ? [.5] : [.2, .32, .44, .56]
    for (const row of rows) if (Math.abs(r - row) < .02) tone *= .8
    if (r > .95) tone *= .86
    return tone
  })
}

