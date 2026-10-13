import * as THREE from 'three/webgpu'
import type { PatternPanel } from '../clothing/document/types'
import { evaluateEdgeAt } from '../clothing/geometry/patternSampling'
import type { CollarSpec, HatSpec, ShoeStyle, TopFabric, TrouserFabric } from './npcWardrobeSpecs'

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
    case 'tricot': return 238 + ((y % 2) ? 2 : -2)
    case 'twill': return 238 + (((x + y * 2) % 5) < 2 ? 2.5 : -1.5) + (hash(x >> 3, y) - .5) * 2
    case 'denim': return 214 + (((x + y * 2) % 6) < 3 ? 7 : -5) + (hash(x, 0) - .5) * 8 + (hash(x >> 1, y >> 4) - .5) * 6
    case 'jersey': return 238 + (hash(x, y) - .5) * 3 + ((x % 2) ? 1 : -1)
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
    const classify = (edge: string) => edge === 'neck' ? 'neck' : edge === 'hem' ? 'hem' : edge.endsWith('sleeve-opening') ? 'cuff' : edge.endsWith('sleeve-top') ? 'sleeve-top' : 'seam'
    const polys = panelPolylines(panel, classify), bounds = panelBounds(panel)
    const neck = polys.find(p => p.kind === 'neck')!, neckY = Math.max(...neck.points.map(p => p.y)), hemY = bounds.minY + bounds.height
    const shoulder = panel.points[`${id}-right-shoulder`]
    return { id, polys, bounds, neckY, hemY, shoulderX: Math.abs(shoulder.x) * .004, front: id === 'torso-front' }
  })
  const trimRaster = new Uint8Array(size * size)
  const shadeAt = (px: number, py: number) => {
    const side = py >= half ? 1 : 0, panel = info[side]
    const u = clamp((px + .5) / size, 0, 1), v = clamp(((py - side * half) - 1 + .5) / 254, 0, 1)
    const X = panel.bounds.minX + u * panel.bounds.width, Y = panel.bounds.minY + v * panel.bounds.height, ax = Math.abs(X)
    let shade = baseShade(fabric.base, px, py)
    const d: Record<string, number> = { neck: Infinity, hem: Infinity, cuff: Infinity, seam: Infinity, 'sleeve-top': Infinity }
    for (const poly of panel.polys) d[poly.kind] = Math.min(d[poly.kind], polyDistance(X, Y, poly))
    const sleeveZone = ax > panel.shoulderX + .06
    // Quilted channels: horizontal on the body, around the arm on the sleeves.
    if (fabric.quilt) {
      const coordinate = sleeveZone ? ax - panel.shoulderX : Y - panel.neckY, c = ((coordinate / fabric.quilt) % 1 + 1) % 1
      const loft = Math.sin(Math.PI * c)
      shade *= .66 + .34 * Math.pow(loft, .55)
      if (c < .035 || c > .965) shade *= .72
    }
    if (d.seam < .004 || d['sleeve-top'] < .004) shade *= .9
    if (d.seam > .004 && d.seam < .009 && !fabric.quilt) shade *= .96
    const rib = (width: number | undefined, distance: number, across: number) => {
      if (!width || distance > width) return
      shade *= .86 + .07 * (across % 2 === 0 ? 1 : -1)
      if (Math.abs(distance - width) < .004) shade *= .86
    }
    rib(fabric.rib?.neck, d.neck, px)
    rib(fabric.rib?.cuff, d.cuff, py)
    rib(fabric.rib?.hem, d.hem, px)
    if (fabric.turnedHem) for (const kind of ['hem', ...(fabric.rib?.cuff ? [] : ['cuff'])]) {
      const dist = d[kind]
      if (dist < .005) shade *= .92
      if (Math.abs(dist - .02) < .0035 || Math.abs(dist - .029) < .003) shade *= .86
    }
    if (!fabric.rib?.neck && d.neck < .006) shade *= .9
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
        for (const sign of [-1, 1]) {
          const x0 = sign * .17, x1 = sign * .27
          const t = clamp((Y - top) / length, 0, 1), lineX = x0 + (x1 - x0) * t
          if (Y > top && Y < top + length && Math.abs(X - lineX) < .006) shade *= .62
          else if (Y > top && Y < top + length && Math.abs(X - lineX) < .016 && (X - lineX) * sign < 0) shade *= .9
        }
      }
      if (fabric.chestPocket) {
        const cx = .18, top = panel.neckY + .18, w = .1, h = .14
        if (Math.abs(X - cx) < w && Y > top && Y < top + h) { shade *= .97; if (Math.abs(Math.abs(X - cx) - w) < .005 || Math.abs(Y - top - h) < .005) shade *= .8; if (Math.abs(Y - top - .02) < .005) shade = Math.min(shade, 90) }
      }
    }
    // Contrast details: alpha mask for the separate 'trim' overlay mesh.
    let trim = 0
    if (fabric.trim?.sleeveStripes && sleeveZone) {
      const dt = d['sleeve-top']
      if ((dt > .012 && dt < .034) || (dt > .05 && dt < .072)) trim = 1
    }
    if (fabric.trim?.chestBand) {
      const top = panel.neckY + .2, bottom = top + .11
      if (Y > top && Y < bottom && ax < panel.shoulderX + .02 && !(panel.front && ax < .024)) trim = 1
    }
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
    return { id, polys, bounds, front: id.endsWith('front'), sign: id.startsWith('negative') ? -1 : 1, waistInner: point('waist-inner'), waistOuter: point('waist-outer'), hip: point('hip'), crotch: point('crotch'), riseTop: point('rise') }
  })
  const trimRaster = new Uint8Array(size * size), pocketRaster = new Uint8Array(size * size), pocketShade = new Uint8Array(size * size)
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
    if (fabric.base === 'denim' && (Math.abs(d.outer - .009) < .0025 || Math.abs(d.inner - .009) < .0025)) shade *= .84
    // Waistband.
    const band = fabric.elasticWaist ? .07 : .05
    if (d.waist < band) {
      shade *= fabric.elasticWaist ? (.9 + .06 * (px % 2 ? 1 : -1)) : .96
      if (Math.abs(d.waist - band) < .004) shade *= .84
      if (!fabric.elasticWaist) for (const f of [.18, .78]) { const lx = panel.waistInner.x + (panel.waistOuter.x - panel.waistInner.x) * f; if (Math.abs(X - lx) < .012 && d.waist < band + .012) shade *= Math.abs(Math.abs(X - lx) - .012) < .004 ? .75 : .97 }
    }
    // Hem.
    if (fabric.cuffRib) {
      if (d.hem < fabric.cuffRib) { shade *= .85 + .07 * (px % 2 ? 1 : -1); if (Math.abs(d.hem - fabric.cuffRib) < .004) shade *= .82 }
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
    if (fabric.sideStripe && d.outer < .03 && d.waist > band && d.hem > (fabric.cuffRib ?? 0)) trimRaster[py * size + px] = 255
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
  if (trimRaster.some(Boolean)) result.trim = { map: greyTexture(`${name}-trim`, size, size, (x, y) => 246 + (hash(x, y >> 1) - .5) * 3, (x, y) => trimRaster[y * size + x]), mask: sampler(trimRaster) }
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

/** Footwear: uppers use the plan-view UVs (u lateral, v heel→toe); soles use cylindrical UVs. */
export function paintShoe(style: ShoeStyle, name: string) {
  const upper = greyTexture(`${name}-upper`, 128, 128, (x, y) => {
    const u = (x + .5) / 128, v = (y + .5) / 128, side = Math.abs(u - .5)
    let tone = style === 'skate' ? 228 + (hash(x >> 1, y >> 1) - .5) * 10 : style === 'runner' ? 236 + ((x + y) % 4 === 0 ? -14 : 0) : 249
    const laceStart = style === 'hightop' ? .3 : .38
    if (side < .17 && v > laceStart && v < .76) tone = style === 'skate' ? 214 : 222
    if (side > .15 && side < .18 && v > laceStart + .02 && v < .75) tone = 180
    const rows = style === 'hightop' ? [.36, .44, .52, .6, .68] : [.46, .54, .62, .7]
    for (const row of rows) if (side < .15 && (Math.abs(v - row - (u - .5) * .2) < .009 || Math.abs(v - row + (u - .5) * .2) < .009)) tone = 128
    if (Math.abs(v - (.84 - side * side * .3)) < .009) tone = 184 // toe cap seam
    if (style === 'classic' || style === 'hightop') { if (v > .86 && (x % 5 === 0) && (y % 5 === 0)) tone = 200 }
    if (style === 'runner') {
      // Abstract layered overlays: two wavy bands on each side (no brand forms).
      for (const k of [0, 1]) if (side > .22 && Math.abs(v - (.35 + k * .2) - Math.sin(side * 18) * .03) < .025) tone = k ? 205 : 175
      if (v < .16) tone = 160 // heel counter
    }
    if (style === 'skate' && side > .25 && Math.abs(v - .52) < .012) tone = 190 // side stitch line
    if (style === 'classic' && side > .26 && Math.abs(v - .38 - side * .3) < .006) tone = 196 // overlay stitch
    if (v < .14 && style !== 'runner') tone = Math.min(tone, 214) // heel tab
    return tone
  })
  const sole = greyTexture(`${name}-sole`, 128, 32, (x, y) => {
    const v = (y + .5) / 32
    let tone = 246
    if (v < .22) tone = style === 'runner' ? 120 : 165 // tread band
    if (Math.abs(v - .22) < .03) tone = 140
    if (style === 'runner' && v > .45 && v < .7) tone = 205 // two-tone midsole
    if (style !== 'runner' && Math.abs(v - .62) < .035 && x % 3 !== 0) tone = 190 // stitch line
    if (v > .93) tone = 225
    return tone
  })
  return { upper, sole }
}

/** Hats: u runs around the head (front centre at u=0/1), v∈[0,.7] crown from the
 * lower edge to the top, v∈[.72,1] brim from the crown outward. */
export function paintHat(kind: HatSpec['kind'], name: string) {
  return greyTexture(`${name}-fabric`, 256, 256, (x, y) => {
    const u = (x + .5) / 256, v = (y + .5) / 256
    if (kind === 'beanie') {
      let tone = 236 * (.9 + .08 * (x % 3 === 0 ? -1 : 1))
      if (v < .26 * .7 / .7 && v < .2) tone *= .96 // turned cuff
      if (Math.abs(v - .2) < .01) tone *= .8
      if (v > .64) tone *= .94
      return tone
    }
    if (v < .7) {
      let tone = baseShade('twill', x, y)
      const panels = kind === 'cap' ? 6 : 4
      if (Math.abs(((u * panels) % 1) - .5) > .49 || ((u * panels) % 1) < .012) tone *= .78 // panel seams (front centre seam on caps)
      if (Math.abs(v - .05) < .012) tone *= .86 // edge stitch
      if (kind === 'cap' && Math.abs(v - .42) < .02 && Math.abs(((u * panels) % 1) - .5) < .05 && Math.abs(u - .0) > .12 && Math.abs(u - 1) > .12) tone *= .7 // eyelets
      if (kind === 'bucket' && (Math.abs(v - .55) < .01 || Math.abs(v - .6) < .01)) tone *= .82
      if (v > .67) tone *= .85 // button / crown top
      return tone
    }
    let tone = baseShade('twill', x, y) * .98
    const r = (v - .72) / .28
    const rows = kind === 'bucket' ? [.12, .26, .4, .54, .68, .82] : [.2, .32, .44, .56]
    for (const row of rows) if (Math.abs(r - row) < .02) tone *= .8
    if (r > .95) tone *= .86
    return tone
  })
}
