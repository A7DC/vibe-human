import { TOP_PATTERN_PRESETS, type TopPattern } from './gameUpstreamGarment'
import { DEFAULT_TROUSER_OUTLINE, type TrouserOutline } from './gameUpstreamTrousers'
import type { ShoeSpec as FootwearShape } from './exportGameGarments'

/**
 * NPC wardrobe library (2001 London estate residents, male). Every garment is
 * DATA on the shared authoring helpers: sewn tops use TopPattern on the original
 * demo T-shirt panels, trousers use a TrouserOutline on the four-panel pattern,
 * footwear uses lofted ShoeRings and hats use a head-fitted dome. Colour is not
 * part of a garment: materials are white and fabric maps are greyscale, so the
 * game tints each material at runtime ('main' | 'trim' | 'sole').
 * No brand names, logos or trademark trims are painted anywhere.
 */
export type GarmentSlot = 'top' | 'outer' | 'bottom' | 'shoes' | 'hat'
export type TintSlot = 'main' | 'trim' | 'sole'

/** Greyscale construction detail painted in pattern space (native units). */
export type TopFabric = {
  base: 'cotton' | 'pique' | 'fleece' | 'nylon' | 'tricot' | 'twill' | 'polar' | 'shell'
  /** Rib knit band widths (native units) at the neck, cuffs and hem. */
  rib?: { neck?: number; cuff?: number; hem?: number }
  /** Self-fabric bands (native units): a sewn waistband and buttoned cuffs, as on a denim jacket. */
  band?: { cuff?: number; hem?: number }
  /** Trucker-jacket seams: a chest yoke with pointed flap pockets, tapering front seams, a back yoke and back seams. */
  trucker?: boolean
  /** Slanted flap pockets with a button, instead of the bare slit of `sidePockets`. */
  flapPockets?: boolean
  /** A curved back yoke (the harrington's umbrella vent). */
  umbrellaYoke?: boolean
  /** Seam lines of a raglan sleeve, neck to underarm. */
  raglanSeams?: boolean
  /** A zipped utility pocket on the left upper sleeve (MA-1). */
  sleevePocket?: boolean
  /** Twin-needle turned hems (tee style) on hem and cuff. */
  turnedHem?: boolean
  zip?: 'full' | 'quarter'
  /** Polo placket with buttons. */
  placket?: boolean
  /** Button-through front: a placket from collar to hem with buttons down it. */
  buttons?: 'full'
  pouch?: 'kangaroo' | 'split'
  /** Horizontal quilted channel spacing (native units), puffer. */
  quilt?: number
  /** Contrast details exported as a separate alpha-masked overlay mesh tinted 'trim'. */
  trim?: {
    sleeveStripes?: boolean; chestBand?: boolean; collarTipping?: boolean
    /** Chest band continued round the sleeves (a hoop). */
    hoop?: boolean
    /** Contrast yoke over chest and shoulders: depth below the shoulder point (native). */
    yoke?: number
    /** Whole sleeves in the contrast colour. */
    sleevePanels?: boolean
    /** Raglan: sleeves plus the diagonal from neck to underarm in the contrast colour. */
    raglan?: boolean
    /** Thin piping along the shoulder and the top of the sleeve. */
    piping?: boolean
    /** Contrast side panels down the side seams and under the sleeves. */
    sidePanels?: boolean
    /** Contrast band above the hem (native width). */
    hemBand?: number
    /** Shell-suit colour block: a diagonal across the upper torso plus the left sleeve. */
    diagonal?: boolean
    /** Bowling-shirt front: a contrast band down each side of the front, shoulder to hem. */
    bowling?: boolean
    /** Contrast cuff band on short sleeves (native width). */
    sleeveBand?: number
    /** Rugby hoops: alternating bands of this width (native) round body and sleeves. */
    hoops?: number
    /** Football sash: a band of this width from the left shoulder to the right hip, front and back. */
    sash?: number
  }
  /** Chest welt / patch pocket (twin: one each side, a trucker jacket's). */
  chestPocket?: boolean | 'twin'
  /** Side slash/welt pockets at the hips. */
  sidePockets?: boolean
}

/** Collar band generated from the actual sewn neckline loop. Profile points are
 * [outward, up] offsets in native units from each neckline sample. Rows from
 * index `conformFrom` lie on the garment surface (fold-down collar leaves). */
export type CollarSpec = { profile: [number, number][]; conformFrom?: number; frontGap?: number; pointLength?: number; texture: 'rib' | 'quilt' | 'plain' | 'fleece'; samples?: number }

export type TopSpec = {
  id: string; slot: 'top' | 'outer'; name: string
  pattern: TopPattern
  /** Nearest installed authoring variant (report/solver identity only). */
  variant: 'tshirt' | 'hoodie' | 'jacket'
  fabric: TopFabric
  collar?: CollarSpec
  hood?: boolean
  /** Offline radial volume along outward normals (native units). */
  puff?: number
  /** Reuse another top's draped geometry (same cut, different construction). */
  sharesGeometryWith?: string
  longSleeves: boolean
  roughness: number
}

export type TrouserFabric = {
  base: 'denim' | 'jersey' | 'twill' | 'tricot' | 'shell' | 'fleece' | 'suiting' | 'cord'
  /** Pressed crease down the middle of each leg, front and back (smart trousers). */
  crease?: boolean
  /** Turned-up hem band of this depth (native units). */
  turnUp?: number
  /** Rib cuff band at the hem (native units). */
  cuffRib?: number
  /** Denim fade on thighs/knees. */
  fade?: boolean
  /** Side stripe overlay (tinted 'trim'). */
  sideStripe?: boolean
  /** Thin side piping (tinted 'trim'). */
  piping?: boolean
  /** Two thin parallel side stripes (tinted 'trim'). */
  twinStripe?: boolean
  /** Wide contrast panel down the outer leg (tinted 'trim'). */
  sidePanel?: boolean
  /** Press studs down the side stripe (tear-away / popper pants). */
  poppers?: boolean
  /** Zipped ankle vents on the outer seam. */
  zipAnkle?: boolean
  /** Cargo bellows pockets overlay on the outer thigh (tinted 'main'). */
  cargoPockets?: boolean
  /** Elastic waist instead of belt loops/fly. */
  elasticWaist?: boolean
}
export type TrouserSpec = { id: string; name: string; outline: TrouserOutline; fabric: TrouserFabric; roughness: number }

export type ShoeStyle = 'classic' | 'runner' | 'skate' | 'hightop' | 'bubble' | 'terrace' | 'boot' | 'court' | 'plimsoll' | 'trail' | 'tech' | 'basketball' | 'chunkyskate' | 'derby' | 'loafer'
export type ShoeSpec = { id: string; name: string; style: ShoeStyle; shape: FootwearShape; roughness: number }

/** cap/flatpeak/trucker/camp/visor carry a front peak (reversed: at the back);
 * bobble is a beanie with a pompom; bell is a rounded crown with a short
 * downturned brim. */
export type HatKind = 'cap' | 'beanie' | 'bucket' | 'flatpeak' | 'reversed' | 'visor' | 'bobble' | 'bell' | 'camp' | 'trucker'
export type HatSpec = {
  id: string; name: string; kind: HatKind
  /** Lower edge heights (native) at the front, sides and back. */
  cut: { front: number; side: number; back: number }
  /** Clearance from the head surface at the edge and at the crown. */
  pad: { edge: number; crown: number }
  roughness: number
}

const outline = (changes: Partial<TrouserOutline>): TrouserOutline => ({ ...DEFAULT_TROUSER_OUTLINE, ...changes })

export const NPC_TOPS: TopSpec[] = [
  { id: 'top-001-tee', slot: 'top', name: 'Plain tee', variant: 'tshirt', pattern: { ...TOP_PATTERN_PRESETS.tshirt, shape: { neckX: .84 } }, longSleeves: false, roughness: .96,
    fabric: { base: 'cotton', rib: { neck: .028 }, turnedHem: true } },
  { id: 'top-002-oversized-tee', slot: 'top', name: 'Oversized tee', variant: 'tshirt', longSleeves: false, roughness: .96,
    pattern: { ease: { hemDrop: .32, hemX: 1.72, underarmX: 1.62, shoulderX: 1.10 }, shape: { shoulderOut: .14, underarmDown: .09 }, sleeve: { endX: 1.0, lift: 0, opening: .44, torsoEase: 1 }, gravityDelay: true },
    fabric: { base: 'cotton', rib: { neck: .03 }, turnedHem: true } },
  { id: 'top-003-polo', slot: 'top', name: 'Polo shirt', variant: 'tshirt', longSleeves: false, roughness: .95,
    pattern: { ...TOP_PATTERN_PRESETS.tshirt, ease: { ...TOP_PATTERN_PRESETS.tshirt.ease, hemDrop: .16 } },
    fabric: { base: 'pique', rib: { cuff: .035 }, turnedHem: true, placket: true, trim: { collarTipping: true } },
    collar: { profile: [[0, 0], [.004, .016], [.002, .03], [.02, .037], [.044, .026], [.066, .008], [.082, -.006]], conformFrom: 4, frontGap: .1, pointLength: 1.35, texture: 'plain' } },
  { id: 'top-004-hoodie', slot: 'top', name: 'Pullover hoodie', variant: 'hoodie', longSleeves: true, roughness: .97, hood: true,
    pattern: { ease: { hemDrop: .22, hemX: 1.50, underarmX: 1.45, shoulderX: 1.12 }, sleeve: { endX: 1.47, lift: .05, opening: .22, torsoEase: 1.16 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { cuff: .05, hem: .06 }, pouch: 'kangaroo' } },
  { id: 'top-005-zip-hoodie', slot: 'top', name: 'Zip hoodie', variant: 'hoodie', longSleeves: true, roughness: .97, hood: true, sharesGeometryWith: 'top-004-hoodie',
    pattern: { ease: { hemDrop: .22, hemX: 1.50, underarmX: 1.45, shoulderX: 1.12 }, sleeve: { endX: 1.47, lift: .05, opening: .22, torsoEase: 1.16 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { cuff: .05, hem: .06 }, zip: 'full', pouch: 'split' } },
  { id: 'top-006-crewneck', slot: 'top', name: 'Crewneck sweatshirt', variant: 'hoodie', longSleeves: true, roughness: .97,
    pattern: { ease: { hemDrop: .17, hemX: 1.38, underarmX: 1.42, shoulderX: 1.10 }, sleeve: { endX: 1.47, lift: .04, opening: .22, torsoEase: 1.08 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { neck: .045, cuff: .055, hem: .07 } },
    collar: { profile: [[0, 0], [.006, .018], [.0, .032]], texture: 'rib' } },
  { id: 'out-001-puffer', slot: 'outer', name: 'Short boxy puffer', variant: 'jacket', longSleeves: true, roughness: .62, puff: .036,
    pattern: { ease: { hemDrop: .07, hemX: 1.5, underarmX: 1.46, shoulderX: 1.14 }, sleeve: { endX: 1.47, lift: .06, opening: .27, torsoEase: 1.12 }, gravityDelay: true },
    fabric: { base: 'nylon', quilt: .13, zip: 'full', rib: { cuff: .03 } },
    collar: { profile: [[0, 0], [.045, .025], [.062, .085], [.052, .145], [.02, .165], [-.006, .15]], texture: 'quilt' } },
  { id: 'out-002-track-jacket', slot: 'outer', name: 'Track jacket', variant: 'jacket', longSleeves: true, roughness: .55,
    pattern: { ease: { hemDrop: .10, hemX: 1.40, underarmX: 1.45, shoulderX: 1.10 }, sleeve: { endX: 1.47, lift: .045, opening: .22, torsoEase: 1.12 }, gravityDelay: true },
    fabric: { base: 'tricot', zip: 'full', rib: { cuff: .04, hem: .05 }, trim: { sleeveStripes: true, chestBand: true } },
    collar: { profile: [[0, 0], [.012, .045], [.014, .085], [.004, .098], [-.006, .088]], texture: 'rib' } },
  { id: 'out-003-harrington', slot: 'outer', name: 'Harrington jacket', variant: 'jacket', longSleeves: true, roughness: .9,
    pattern: { ease: { hemDrop: .06, hemX: 1.40, underarmX: 1.48, shoulderX: 1.12 }, sleeve: { endX: 1.47, lift: .05, opening: .22, torsoEase: 1.14 }, gravityDelay: true },
    fabric: { base: 'twill', zip: 'full', rib: { cuff: .05, hem: .075 }, sidePockets: true , flapPockets: true, umbrellaYoke: true, raglanSeams: true },
    collar: { profile: [[0, 0], [.006, .03], [.0, .05], [.025, .058], [.05, .04], [.072, .014]], conformFrom: 4, frontGap: .06, pointLength: 1.2, texture: 'plain' } },
  { id: 'out-004-work-fleece', slot: 'outer', name: 'Quarter-zip work fleece', variant: 'jacket', longSleeves: true, roughness: .99,
    pattern: { ease: { hemDrop: .14, hemX: 1.45, underarmX: 1.45, shoulderX: 1.10 }, sleeve: { endX: 1.47, lift: .045, opening: .22, torsoEase: 1.12 }, gravityDelay: true },
    fabric: { base: 'polar', zip: 'quarter', rib: { cuff: .03, hem: .035 }, chestPocket: true },
    collar: { profile: [[0, 0], [.014, .05], [.012, .10], [.0, .118], [-.012, .105]], texture: 'fleece' } },
  // ---- JB Sports range (2001 London sportswear): tracksuit tops ----
  { id: 'out-005-shell-suit-jacket', slot: 'outer', name: 'Shell-suit jacket', variant: 'jacket', longSleeves: true, roughness: .45,
    pattern: { ease: { hemDrop: .12, hemX: 1.55, underarmX: 1.55, shoulderX: 1.14 }, shape: { shoulderOut: .05 }, sleeve: { endX: 1.47, lift: .05, opening: .24, torsoEase: 1.16 }, gravityDelay: true },
    fabric: { base: 'shell', zip: 'full', rib: { cuff: .045, hem: .055 }, trim: { diagonal: true } },
    collar: { profile: [[0, 0], [.012, .04], [.012, .075], [0, .085]], texture: 'plain' } },
  { id: 'out-006-funnel-track-top', slot: 'outer', name: 'Funnel-neck track top', variant: 'jacket', longSleeves: true, roughness: .55,
    pattern: { ease: { hemDrop: .12, hemX: 1.38, underarmX: 1.42, shoulderX: 1.08 }, sleeve: { endX: 1.47, lift: .045, opening: .22, torsoEase: 1.10 }, gravityDelay: true },
    fabric: { base: 'tricot', zip: 'quarter', rib: { cuff: .04, hem: .045 }, trim: { piping: true } },
    collar: { profile: [[0, 0], [.01, .05], [.012, .10], [.008, .13], [-.004, .135]], texture: 'rib' } },
  { id: 'out-007-piped-track-jacket', slot: 'outer', name: 'Piped track jacket', variant: 'jacket', longSleeves: true, roughness: .5,
    pattern: { ease: { hemDrop: .08, hemX: 1.36, underarmX: 1.42, shoulderX: 1.08 }, sleeve: { endX: 1.47, lift: .045, opening: .22, torsoEase: 1.10 }, gravityDelay: true },
    fabric: { base: 'tricot', zip: 'full', rib: { cuff: .035, hem: .04 }, trim: { piping: true, collarTipping: true } },
    collar: { profile: [[0, 0], [.012, .045], [.014, .085], [.004, .098], [-.006, .088]], texture: 'rib' } },
  { id: 'out-008-retro-track-top', slot: 'outer', name: 'Retro two-tone track top', variant: 'jacket', longSleeves: true, roughness: .55,
    pattern: { ease: { hemDrop: .10, hemX: 1.42, underarmX: 1.46, shoulderX: 1.10 }, sleeve: { endX: 1.47, lift: .045, opening: .22, torsoEase: 1.12 }, gravityDelay: true },
    fabric: { base: 'tricot', zip: 'full', rib: { cuff: .05, hem: .06 }, trim: { yoke: .36, sleevePanels: true } },
    collar: { profile: [[0, 0], [.012, .045], [.014, .085], [.004, .098], [-.006, .088]], texture: 'rib' } },
  { id: 'out-009-cagoule', slot: 'outer', name: 'Overhead cagoule', variant: 'jacket', longSleeves: true, roughness: .4, hood: true,
    pattern: { ease: { hemDrop: .24, hemX: 1.60, underarmX: 1.55, shoulderX: 1.14 }, shape: { shoulderOut: .06 }, sleeve: { endX: 1.47, lift: .05, opening: .25, torsoEase: 1.18 }, gravityDelay: true },
    fabric: { base: 'shell', zip: 'quarter', pouch: 'kangaroo', rib: { cuff: .025 } } },
  { id: 'out-010-hooded-track-top', slot: 'outer', name: 'Hooded track top', variant: 'jacket', longSleeves: true, roughness: .55, hood: true,
    pattern: { ease: { hemDrop: .12, hemX: 1.44, underarmX: 1.46, shoulderX: 1.10 }, sleeve: { endX: 1.47, lift: .05, opening: .22, torsoEase: 1.14 }, gravityDelay: true },
    fabric: { base: 'tricot', zip: 'full', rib: { cuff: .045, hem: .05 }, trim: { sleeveStripes: true } } },
  { id: 'out-011-oversized-track-jacket', slot: 'outer', name: 'Oversized track jacket', variant: 'jacket', longSleeves: true, roughness: .55,
    pattern: { ease: { hemDrop: .18, hemX: 1.62, underarmX: 1.58, shoulderX: 1.12 }, shape: { shoulderOut: .12, underarmDown: .06 }, sleeve: { endX: 1.47, lift: .05, opening: .26, torsoEase: 1.18 }, gravityDelay: true },
    fabric: { base: 'tricot', zip: 'full', rib: { cuff: .05, hem: .06 }, trim: { sleeveStripes: true, sidePanels: true } },
    collar: { profile: [[0, 0], [.012, .045], [.014, .085], [.004, .098], [-.006, .088]], texture: 'rib' } },
  { id: 'out-012-drill-top', slot: 'outer', name: 'Quarter-zip drill top', variant: 'jacket', longSleeves: true, roughness: .5,
    pattern: { ease: { hemDrop: .08, hemX: 1.32, underarmX: 1.40, shoulderX: 1.06 }, sleeve: { endX: 1.47, lift: .04, opening: .22, torsoEase: 1.08 }, gravityDelay: true },
    fabric: { base: 'tricot', zip: 'quarter', rib: { cuff: .03, hem: .035 }, trim: { raglan: true } },
    collar: { profile: [[0, 0], [.01, .045], [.011, .085], [.002, .1], [-.006, .094]], texture: 'rib' } },
  // ---- Hoodies ----
  { id: 'top-007-oversized-hoodie', slot: 'top', name: 'Oversized hoodie', variant: 'hoodie', longSleeves: true, roughness: .97, hood: true,
    pattern: { ease: { hemDrop: .32, hemX: 1.66, underarmX: 1.60, shoulderX: 1.12 }, shape: { shoulderOut: .14, underarmDown: .08 }, sleeve: { endX: 1.47, lift: .05, opening: .26, torsoEase: 1.18 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { cuff: .06, hem: .07 }, pouch: 'kangaroo' } },
  { id: 'top-008-two-tone-hoodie', slot: 'top', name: 'Two-tone hoodie', variant: 'hoodie', longSleeves: true, roughness: .97, hood: true,
    pattern: { ease: { hemDrop: .20, hemX: 1.46, underarmX: 1.44, shoulderX: 1.10 }, sleeve: { endX: 1.47, lift: .05, opening: .22, torsoEase: 1.14 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { cuff: .05, hem: .06 }, pouch: 'kangaroo', trim: { yoke: .36 } } },
  { id: 'top-009-hoop-hoodie', slot: 'top', name: 'Chest-hoop hoodie', variant: 'hoodie', longSleeves: true, roughness: .97, hood: true,
    pattern: { ease: { hemDrop: .24, hemX: 1.54, underarmX: 1.48, shoulderX: 1.12 }, sleeve: { endX: 1.47, lift: .05, opening: .22, torsoEase: 1.16 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { cuff: .05, hem: .07 }, pouch: 'kangaroo', trim: { hoop: true } } },
  { id: 'top-010-quarter-zip-sweat', slot: 'top', name: 'Quarter-zip sweat', variant: 'hoodie', longSleeves: true, roughness: .97,
    pattern: { ease: { hemDrop: .16, hemX: 1.38, underarmX: 1.42, shoulderX: 1.10 }, sleeve: { endX: 1.47, lift: .04, opening: .22, torsoEase: 1.08 }, gravityDelay: true },
    fabric: { base: 'fleece', zip: 'quarter', rib: { cuff: .055, hem: .07 } },
    collar: { profile: [[0, 0], [.012, .05], [.013, .1], [.004, .12], [-.008, .112]], texture: 'rib' } },
  { id: 'top-011-cropped-hoodie', slot: 'top', name: 'Boxy cropped hoodie', variant: 'hoodie', longSleeves: true, roughness: .97, hood: true,
    pattern: { ease: { hemDrop: .04, hemX: 1.62, underarmX: 1.52, shoulderX: 1.12 }, sleeve: { endX: 1.47, lift: .05, opening: .22, torsoEase: 1.16 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { cuff: .05, hem: .08 }, pouch: 'kangaroo' } },
  { id: 'top-012-polar-zip-hoodie', slot: 'top', name: 'Polar fleece zip hoodie', variant: 'hoodie', longSleeves: true, roughness: .99, hood: true,
    pattern: { ease: { hemDrop: .18, hemX: 1.48, underarmX: 1.46, shoulderX: 1.12 }, sleeve: { endX: 1.47, lift: .05, opening: .22, torsoEase: 1.14 }, gravityDelay: true },
    fabric: { base: 'polar', zip: 'full', rib: { cuff: .035, hem: .04 }, pouch: 'split' } },
  { id: 'top-013-raglan-hoodie', slot: 'top', name: 'Raglan hoodie', variant: 'hoodie', longSleeves: true, roughness: .97, hood: true,
    pattern: { ease: { hemDrop: .22, hemX: 1.50, underarmX: 1.46, shoulderX: 1.12 }, sleeve: { endX: 1.47, lift: .05, opening: .22, torsoEase: 1.16 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { cuff: .05, hem: .06 }, pouch: 'kangaroo', trim: { raglan: true } } },
  // ---- Darts shirts (player range, December 2026): loose short-sleeved match shirts ----
  // Sublimated polyester match shirt: long loose body, wide sleeves to above the elbow.
  { id: 'top-014-darts-shirt', slot: 'top', name: 'Darts match shirt', variant: 'tshirt', longSleeves: false, roughness: .7,
    pattern: { ease: { hemDrop: .26, hemX: 1.56, underarmX: 1.50, shoulderX: 1.10 }, shape: { shoulderOut: .05, underarmDown: .04 }, sleeve: { endX: 1.02, lift: .02, opening: .32, torsoEase: 1 }, gravityDelay: true },
    fabric: { base: 'tricot', turnedHem: true, placket: true, trim: { sidePanels: true, collarTipping: true } },
    collar: { profile: [[0, 0], [.004, .016], [.002, .03], [.02, .037], [.044, .026], [.066, .008], [.082, -.006]], conformFrom: 4, frontGap: .1, pointLength: 1.35, texture: 'plain' } },
  // Modern pro cut: zip neck with a stand collar, raglan panels, slimmer sleeves.
  { id: 'top-015-darts-zip-shirt', slot: 'top', name: 'Zip-neck darts shirt', variant: 'tshirt', longSleeves: false, roughness: .65,
    pattern: { ease: { hemDrop: .22, hemX: 1.48, underarmX: 1.46, shoulderX: 1.08 }, sleeve: { endX: .98, lift: .02, opening: .30, torsoEase: 1 }, gravityDelay: true },
    fabric: { base: 'tricot', turnedHem: true, zip: 'quarter', trim: { raglan: true, sleeveBand: .05 } },
    collar: { profile: [[0, 0], [.01, .035], [.011, .065], [.003, .076], [-.004, .07]], texture: 'rib' } },
  // Button-through pub shirt (the bowling-shirt look): camp collar, boxy, front bands.
  { id: 'top-016-bowling-shirt', slot: 'top', name: 'Button-through pub shirt', variant: 'tshirt', longSleeves: false, roughness: .82,
    pattern: { ease: { hemDrop: .16, hemX: 1.60, underarmX: 1.54, shoulderX: 1.12 }, shape: { shoulderOut: .06, hemX: 1.04 }, sleeve: { endX: .95, lift: .01, opening: .34, torsoEase: 1 }, gravityDelay: true },
    fabric: { base: 'cotton', turnedHem: true, buttons: 'full', chestPocket: true, trim: { bowling: true } },
    collar: { profile: [[0, 0], [.004, .012], [.002, .022], [.028, .028], [.06, .018], [.09, .0]], conformFrom: 3, frontGap: .16, pointLength: 1.3, texture: 'plain' } },
  // 1980s pub-league shirt: fitted, big pointed collar, contrast yoke and cuff bands.
  { id: 'top-017-retro-darts-shirt', slot: 'top', name: 'Retro league shirt', variant: 'tshirt', longSleeves: false, roughness: .6,
    pattern: { ease: { hemDrop: .18, hemX: 1.40, underarmX: 1.40, shoulderX: 1.08 }, sleeve: { endX: .9, lift: .01, opening: .29, torsoEase: 1 }, gravityDelay: true },
    fabric: { base: 'tricot', turnedHem: true, placket: true, trim: { yoke: .3, sleeveBand: .045 } },
    collar: { profile: [[0, 0], [.004, .016], [.002, .03], [.024, .038], [.058, .028], [.096, .008], [.122, -.01]], conformFrom: 4, frontGap: .08, pointLength: 1.9, texture: 'plain' } },
  // ---- Player range, December 2026: shapes beyond sportswear ----
  // Sash football shirt: short sleeves, crew rib neck, the sash shoulder to hip.
  { id: 'top-018-football-shirt', slot: 'top', name: 'Sash football shirt', variant: 'tshirt', longSleeves: false, roughness: .6,
    pattern: { ease: { hemDrop: .2, hemX: 1.46, underarmX: 1.44, shoulderX: 1.08 }, sleeve: { endX: .92, lift: .02, opening: .30, torsoEase: 1 }, gravityDelay: true },
    fabric: { base: 'tricot', rib: { neck: .03 }, turnedHem: true, trim: { sash: .17, sleeveBand: .03 } },
    collar: { profile: [[0, 0], [.006, .018], [.0, .03]], texture: 'rib' } },
  // Hooped rugby shirt: heavy cotton, long sleeves, polo collar and placket.
  { id: 'top-019-rugby-shirt', slot: 'top', name: 'Hooped rugby shirt', variant: 'hoodie', longSleeves: true, roughness: .95,
    pattern: { ease: { hemDrop: .2, hemX: 1.44, underarmX: 1.44, shoulderX: 1.10 }, sleeve: { endX: 1.47, lift: .04, opening: .23, torsoEase: 1.1 }, gravityDelay: true },
    fabric: { base: 'cotton', rib: { cuff: .05 }, turnedHem: true, placket: true, trim: { hoops: .085 } },
    collar: { profile: [[0, 0], [.004, .03], [.0, .056], [.024, .066], [.054, .048], [.082, .02], [.1, -.004]], conformFrom: 4, frontGap: .1, pointLength: 1.4, texture: 'plain' } },
  // Oxford button-down: long sleeves, pointed collar, buttons to the hem, a chest pocket.
  { id: 'top-020-oxford-shirt', slot: 'top', name: 'Oxford shirt', variant: 'hoodie', longSleeves: true, roughness: .9,
    pattern: { ease: { hemDrop: .22, hemX: 1.42, underarmX: 1.42, shoulderX: 1.08 }, sleeve: { endX: 1.47, lift: .04, opening: .23, torsoEase: 1.08 }, gravityDelay: true },
    fabric: { base: 'cotton', turnedHem: true, buttons: 'full', chestPocket: true },
    collar: { profile: [[0, 0], [.004, .026], [.0, .046], [.024, .056], [.052, .04], [.078, .012]], conformFrom: 4, frontGap: .05, pointLength: 1.6, texture: 'plain' } },
  // MA-1 bomber: nylon, a little padded, rib collar, cuffs and hem.
  { id: 'out-013-bomber-jacket', slot: 'outer', name: 'Bomber jacket', variant: 'jacket', longSleeves: true, roughness: .45, puff: .006,
    pattern: { ease: { hemDrop: .04, hemX: 1.42, underarmX: 1.44, shoulderX: 1.10 }, sleeve: { endX: 1.47, lift: .045, opening: .21, torsoEase: 1.10 }, gravityDelay: true },
    fabric: { base: 'shell', zip: 'full', rib: { cuff: .055, hem: .085 }, sidePockets: true, flapPockets: true, sleevePocket: true, trim: { piping: true } },
    collar: { profile: [[0, 0], [.012, .04], [.012, .075], [.002, .088], [-.006, .08]], texture: 'rib' } },
  // Denim trucker jacket: buttons to the hem, fold-down collar, chest pocket, waistband.
  { id: 'out-014-denim-jacket', slot: 'outer', name: 'Denim jacket', variant: 'jacket', longSleeves: true, roughness: .92,
    pattern: { ease: { hemDrop: .02, hemX: 1.40, underarmX: 1.42, shoulderX: 1.08 }, sleeve: { endX: 1.47, lift: .045, opening: .22, torsoEase: 1.10 }, gravityDelay: true },
    fabric: { base: 'twill', buttons: 'full', trucker: true, band: { cuff: .05, hem: .06 } },
    collar: { profile: [[0, 0], [.004, .016], [.002, .03], [.02, .037], [.05, .024], [.078, .004], [.098, -.012]], conformFrom: 4, frontGap: .05, pointLength: 1.5, texture: 'plain' } },
  // Darts team jacket (varsity cut): satin body, contrast sleeves, striped rib.
  { id: 'out-015-team-jacket', slot: 'outer', name: 'Darts team jacket', variant: 'jacket', longSleeves: true, roughness: .35,
    pattern: { ease: { hemDrop: .05, hemX: 1.40, underarmX: 1.42, shoulderX: 1.08 }, sleeve: { endX: 1.47, lift: .045, opening: .21, torsoEase: 1.10 }, gravityDelay: true },
    fabric: { base: 'shell', buttons: 'full', rib: { cuff: .055, hem: .075 }, sidePockets: true, trim: { sleevePanels: true } },
    collar: { profile: [[0, 0], [.012, .04], [.012, .07], [.002, .082], [-.006, .075]], texture: 'rib' } },
]

export const NPC_BOTTOMS: TrouserSpec[] = [
  { id: 'bot-001-baggy-jeans', name: 'Baggy jeans', roughness: .97, fabric: { base: 'denim', fade: true },
    outline: outline({ 'waist-outer': [.41, 2.02], hip: [.62, 1.62], 'outer-knee': [.62, .97], 'hem-outer': [.60, .13], 'hem-inner': [-.09, .13], 'inner-knee': [-.11, .97], crotch: [-.10, 1.34], rise: [-.03, 1.66] }) },
  // Worn long in 2001: the hem stacks on the trainer instead of stopping at the ankle.
  { id: 'bot-002-straight-jeans', name: 'Straight jeans', roughness: .97, fabric: { base: 'denim', fade: true }, outline: outline({ 'hem-outer': [.43, .15], 'hem-inner': [-.025, .15] }) },
  { id: 'bot-003-tracksuit-bottoms', name: 'Tracksuit bottoms', roughness: .9, fabric: { base: 'jersey', cuffRib: .07, sideStripe: true, elasticWaist: true },
    outline: outline({ hip: [.56, 1.64], 'outer-knee': [.50, .97], 'hem-outer': [.31, .17], 'hem-inner': [.02, .17], 'inner-knee': [-.06, .97], crotch: [-.08, 1.42] }) },
  { id: 'bot-004-cargo-trousers', name: 'Cargo trousers', roughness: .97, fabric: { base: 'twill', cargoPockets: true },
    outline: outline({ hip: [.58, 1.65], 'outer-knee': [.55, .97], 'hem-outer': [.50, .14], 'hem-inner': [-.05, .14], 'inner-knee': [-.075, .97], crotch: [-.085, 1.44] }) },
  { id: 'bot-005-bootcut-jeans', name: 'Bootcut jeans', roughness: .97, fabric: { base: 'denim', fade: true },
    outline: outline({ 'outer-knee': [.47, .97], 'hem-outer': [.53, .13], 'hem-inner': [-.075, .13], 'inner-knee': [-.045, .97] }) },
  { id: 'bot-006-shell-suit-bottoms', name: 'Shell-suit bottoms', roughness: .45, fabric: { base: 'shell', cuffRib: .05, elasticWaist: true, sidePanel: true },
    outline: outline({ hip: [.60, 1.64], 'outer-knee': [.58, .97], 'hem-outer': [.40, .17], 'hem-inner': [-.02, .17], 'inner-knee': [-.10, .97], crotch: [-.10, 1.40] }) },
  { id: 'bot-007-open-hem-track-pants', name: 'Open-hem track pants', roughness: .55, fabric: { base: 'tricot', elasticWaist: true, piping: true },
    outline: outline({ hip: [.55, 1.65], 'outer-knee': [.52, .97], 'hem-outer': [.50, .15], 'hem-inner': [-.06, .15], 'inner-knee': [-.08, .97], crotch: [-.08, 1.43] }) },
  { id: 'bot-008-popper-pants', name: 'Popper track pants', roughness: .55, fabric: { base: 'tricot', elasticWaist: true, poppers: true },
    outline: outline({ hip: [.57, 1.65], 'outer-knee': [.57, .97], 'hem-outer': [.56, .15], 'hem-inner': [-.10, .15], 'inner-knee': [-.10, .97], crotch: [-.09, 1.42] }) },
  { id: 'bot-009-slim-joggers', name: 'Slim cuffed joggers', roughness: .95, fabric: { base: 'fleece', cuffRib: .06, elasticWaist: true },
    outline: outline({ hip: [.52, 1.66], 'outer-knee': [.45, .97], 'hem-outer': [.30, .18], 'hem-inner': [.03, .18], 'inner-knee': [-.04, .97], crotch: [-.07, 1.45] }) },
  { id: 'bot-010-baggy-joggers', name: 'Baggy fleece joggers', roughness: .95, fabric: { base: 'fleece', cuffRib: .08, elasticWaist: true, twinStripe: true },
    outline: outline({ hip: [.62, 1.62], 'outer-knee': [.60, .97], 'hem-outer': [.36, .16], 'hem-inner': [-.01, .16], 'inner-knee': [-.12, .97], crotch: [-.11, 1.36] }) },
  // ---- Player range, December 2026 ----
  // Darts trousers: the PDC wants dark smart trousers on stage. Smooth suiting, pressed creases, slim straight leg.
  { id: 'bot-012-darts-trousers', name: 'Smart darts trousers', roughness: .78, fabric: { base: 'suiting', crease: true },
    outline: outline({ hip: [.52, 1.67], 'outer-knee': [.46, .97], 'hem-outer': [.40, .16], 'hem-inner': [-.02, .16], 'inner-knee': [-.045, .97], crotch: [-.07, 1.48] }) },
  // Slim chinos with a turn-up.
  { id: 'bot-013-chinos', name: 'Slim chinos', roughness: .93, fabric: { base: 'twill', turnUp: .045 },
    outline: outline({ hip: [.52, 1.67], 'outer-knee': [.45, .97], 'hem-outer': [.38, .17], 'hem-inner': [-.01, .17], 'inner-knee': [-.04, .97], crotch: [-.07, 1.48] }) },
  // Corduroy trousers: chunky wales, a straight leg.
  { id: 'bot-014-cords', name: 'Corduroy trousers', roughness: .97, fabric: { base: 'cord' },
    outline: outline({ hip: [.55, 1.66], 'outer-knee': [.5, .97], 'hem-outer': [.46, .16], 'hem-inner': [-.04, .16], 'inner-knee': [-.06, .97], crotch: [-.075, 1.46] }) },
  { id: 'bot-011-drill-pants', name: 'Zip-ankle drill pants', roughness: .55, fabric: { base: 'tricot', elasticWaist: true, piping: true, zipAnkle: true },
    outline: outline({ hip: [.52, 1.66], 'outer-knee': [.46, .97], 'hem-outer': [.38, .18], 'hem-inner': [0, .18], 'inner-knee': [-.045, .97], crotch: [-.07, 1.46] }) },
]

export const NPC_SHOES: ShoeSpec[] = [
  { id: 'sho-001-classic-trainer', name: 'Classic white low-top', style: 'classic', roughness: .7, shape: { padX: .025, padZ: .041, shiftZ: .014, sides: 18,
    sole: [{ y: .006, x: 1, z: 1 }, { y: .045, x: 1.01, z: 1.0 }, { y: .086, x: .985, z: .99 }],
    upper: [{ y: .08, x: .965, z: .975 }, { y: .135, x: .9, z: .93, cz: -.008, tilt: .035 }, { y: .195, x: .8, z: .64, cz: -.025, tilt: .03 }, { y: .25, x: .71, z: .33, czFraction: .31 }] } },
  { id: 'sho-002-runner', name: 'Chunky runner', style: 'runner', roughness: .75, shape: { padX: .032, padZ: .046, shiftZ: .016, sides: 18,
    sole: [{ y: .005, x: 1.02, z: 1 }, { y: .055, x: 1.045, z: 1.005 }, { y: .108, x: .99, z: .985, tilt: .02 }],
    upper: [{ y: .1, x: .975, z: .975, tilt: .02 }, { y: .155, x: .93, z: .94, cz: -.008, tilt: .04 }, { y: .215, x: .85, z: .68, cz: -.02, tilt: .03 }, { y: .268, x: .77, z: .38, czFraction: .30 }] } },
  { id: 'sho-003-skate-shoe', name: 'Skate shoe', style: 'skate', roughness: .9, shape: { padX: .036, padZ: .036, shiftZ: .012, sides: 18,
    sole: [{ y: .005, x: 1.02, z: 1 }, { y: .062, x: 1.025, z: 1 }],
    upper: [{ y: .058, x: 1.0, z: .985 }, { y: .128, x: .955, z: .945, cz: -.008, tilt: .035 }, { y: .19, x: .87, z: .66, cz: -.022, tilt: .03 }, { y: .245, x: .78, z: .36, czFraction: .30 }] } },
  { id: 'sho-004-high-top', name: 'High-top', style: 'hightop', roughness: .72, shape: { padX: .026, padZ: .04, shiftZ: .014, sides: 18,
    sole: [{ y: .006, x: 1, z: 1 }, { y: .045, x: 1.01, z: 1 }, { y: .082, x: .985, z: .99 }],
    upper: [{ y: .076, x: .965, z: .975 }, { y: .135, x: .9, z: .93, cz: -.008, tilt: .035 }, { y: .195, x: .82, z: .7, cz: -.03, tilt: .03 }, { y: .25, x: 1.05, z: 1.12, section: .045, cz: -.008 }, { y: .315, x: 1, z: 1, section: .04 }, { y: .38, x: 1, z: 1, section: .042 }] } },
  { id: 'sho-005-bubble-runner', name: 'Air-bubble runner', style: 'bubble', roughness: .6, shape: { padX: .03, padZ: .045, shiftZ: .015, sides: 18,
    sole: [{ y: .005, x: 1.02, z: 1 }, { y: .06, x: 1.04, z: 1.005 }, { y: .118, x: .99, z: .985, tilt: .025 }],
    upper: [{ y: .11, x: .97, z: .975, tilt: .025 }, { y: .165, x: .92, z: .93, cz: -.008, tilt: .04 }, { y: .222, x: .83, z: .66, cz: -.02, tilt: .03 }, { y: .272, x: .74, z: .36, czFraction: .30 }] } },
  { id: 'sho-006-terrace-trainer', name: 'Suede terrace trainer', style: 'terrace', roughness: .95, shape: { padX: .018, padZ: .036, shiftZ: .014, sides: 18,
    sole: [{ y: .006, x: 1, z: 1 }, { y: .04, x: 1.0, z: .995 }],
    upper: [{ y: .036, x: .97, z: .98 }, { y: .11, x: .88, z: .92, cz: -.008, tilt: .04 }, { y: .18, x: .76, z: .60, cz: -.025, tilt: .03 }, { y: .228, x: .66, z: .30, czFraction: .31 }] } },
  { id: 'sho-007-work-boot', name: 'Nubuck work boot', style: 'boot', roughness: .97, shape: { padX: .04, padZ: .05, shiftZ: .012, sides: 18,
    sole: [{ y: .005, x: 1.03, z: 1.01 }, { y: .05, x: 1.04, z: 1.01 }, { y: .085, x: 1.0, z: .995 }],
    upper: [{ y: .08, x: .985, z: .985 }, { y: .15, x: .95, z: .95, cz: -.006, tilt: .03 }, { y: .215, x: .88, z: .72, cz: -.03, tilt: .02 }, { y: .27, x: 1.0, z: 1.04, section: .045, cz: -.01 }, { y: .34, x: .98, z: 1.0, section: .038 }, { y: .40, x: 1.0, z: 1.0, section: .04 }] } },
  { id: 'sho-008-court-classic', name: 'Leather court classic', style: 'court', roughness: .6, shape: { padX: .03, padZ: .042, shiftZ: .014, sides: 18,
    sole: [{ y: .006, x: 1.01, z: 1 }, { y: .05, x: 1.02, z: 1 }, { y: .10, x: .99, z: .99 }],
    upper: [{ y: .094, x: .97, z: .975 }, { y: .15, x: .91, z: .935, cz: -.008, tilt: .035 }, { y: .21, x: .82, z: .66, cz: -.025, tilt: .03 }, { y: .262, x: .73, z: .35, czFraction: .31 }] } },
  { id: 'sho-009-plimsoll', name: 'Canvas plimsoll', style: 'plimsoll', roughness: .97, shape: { padX: .018, padZ: .034, shiftZ: .012, sides: 18,
    sole: [{ y: .005, x: 1, z: 1 }, { y: .035, x: 1.0, z: .995 }],
    upper: [{ y: .03, x: .97, z: .98 }, { y: .09, x: .90, z: .93, cz: -.006, tilt: .045 }, { y: .15, x: .78, z: .60, cz: -.02, tilt: .035 }, { y: .20, x: .66, z: .30, czFraction: .30 }] } },
  { id: 'sho-010-trail-runner', name: 'Trail runner', style: 'trail', roughness: .8, shape: { padX: .034, padZ: .046, shiftZ: .016, sides: 18,
    sole: [{ y: .005, x: 1.04, z: 1.01 }, { y: .06, x: 1.05, z: 1.01 }, { y: .105, x: 1.0, z: .99, tilt: .02 }],
    upper: [{ y: .098, x: .98, z: .98, tilt: .02 }, { y: .16, x: .94, z: .94, cz: -.008, tilt: .04 }, { y: .225, x: .86, z: .70, cz: -.02, tilt: .03 }, { y: .278, x: .78, z: .40, czFraction: .30 }] } },
  { id: 'sho-011-tech-runner', name: 'Sleek tech runner', style: 'tech', roughness: .8, shape: { padX: .02, padZ: .04, shiftZ: .015, sides: 18,
    sole: [{ y: .005, x: 1, z: 1 }, { y: .05, x: 1.01, z: 1 }, { y: .085, x: .98, z: .985, tilt: .02 }],
    upper: [{ y: .08, x: .95, z: .97, tilt: .02 }, { y: .14, x: .86, z: .90, cz: -.01, tilt: .05 }, { y: .20, x: .74, z: .58, cz: -.02, tilt: .03 }, { y: .25, x: .64, z: .30, czFraction: .30 }] } },
  { id: 'sho-012-basketball-mid', name: 'Basketball mid', style: 'basketball', roughness: .65, shape: { padX: .03, padZ: .042, shiftZ: .014, sides: 18,
    sole: [{ y: .006, x: 1.02, z: 1 }, { y: .05, x: 1.03, z: 1 }, { y: .095, x: .99, z: .99 }],
    upper: [{ y: .09, x: .97, z: .975 }, { y: .15, x: .92, z: .935, cz: -.008, tilt: .035 }, { y: .21, x: .85, z: .72, cz: -.03, tilt: .03 }, { y: .265, x: 1.0, z: 1.05, section: .042, cz: -.008 }, { y: .33, x: 1.0, z: 1.0, section: .04 }] } },
  { id: 'sho-013-chunky-skate', name: 'Puffy skate shoe', style: 'chunkyskate', roughness: .92, shape: { padX: .045, padZ: .042, shiftZ: .012, sides: 18,
    sole: [{ y: .005, x: 1.03, z: 1 }, { y: .07, x: 1.035, z: 1 }],
    upper: [{ y: .066, x: 1.01, z: .99 }, { y: .14, x: .98, z: .955, cz: -.008, tilt: .03 }, { y: .205, x: .92, z: .70, cz: -.022, tilt: .025 }, { y: .262, x: .84, z: .40, czFraction: .30 }] } },
  // ---- Player range, December 2026: smart shoes for the oche ----
  // Polished derby with a brogued toe cap on a thin welted sole.
  { id: 'sho-014-derby', name: 'Polished derby', style: 'derby', roughness: .34, shape: { padX: .02, padZ: .05, shiftZ: .022, sides: 24, last: true,
    sole: [{ y: .004, x: 1.0, z: 1.0 }, { y: .04, x: 1.01, z: 1.0 }],
    upper: [{ y: .038, x: .975, z: .985 }, { y: .085, x: .955, z: .97, tilt: .006 }, { y: .13, x: .91, z: .9, cz: -.012, tilt: .03 }, { y: .175, x: .84, z: .7, cz: -.03, tilt: .04 }, { y: .205, x: .8, z: .52, cz: -.03, tilt: .03 }, { y: .245, x: .64, z: .3, czFraction: .27 }] } },
  // Penny loafer: no laces, a moccasin apron and a strap across the vamp.
  { id: 'sho-015-loafer', name: 'Penny loafer', style: 'loafer', roughness: .38, shape: { padX: .02, padZ: .05, shiftZ: .022, sides: 24, last: true,
    sole: [{ y: .004, x: 1.0, z: 1.0 }, { y: .04, x: 1.01, z: 1.0 }],
    upper: [{ y: .038, x: .975, z: .985 }, { y: .085, x: .955, z: .97, tilt: .006 }, { y: .13, x: .915, z: .9, cz: -.012, tilt: .03 }, { y: .172, x: .86, z: .7, cz: -.03, tilt: .04 }, { y: .2, x: .8, z: .5, cz: -.03, tilt: .025 }, { y: .238, x: .65, z: .3, czFraction: .27 }] } },
]

export const NPC_HATS: HatSpec[] = [
  { id: 'hat-001-cap', name: 'Baseball cap', kind: 'cap', cut: { front: 3.36, side: 3.315, back: 3.28 }, pad: { edge: .018, crown: .04 }, roughness: .95 },
  { id: 'hat-002-beanie', name: 'Beanie', kind: 'beanie', cut: { front: 3.385, side: 3.25, back: 3.2 }, pad: { edge: .024, crown: .055 }, roughness: .99 },
  { id: 'hat-003-bucket', name: 'Bucket hat', kind: 'bucket', cut: { front: 3.4, side: 3.365, back: 3.33 }, pad: { edge: .026, crown: .04 }, roughness: .95 },
  { id: 'hat-004-flat-peak', name: 'Flat-peak fitted cap', kind: 'flatpeak', cut: { front: 3.375, side: 3.325, back: 3.285 }, pad: { edge: .018, crown: .04 }, roughness: .95 },
  { id: 'hat-005-reversed-cap', name: 'Cap worn backwards', kind: 'reversed', cut: { front: 3.32, side: 3.30, back: 3.30 }, pad: { edge: .018, crown: .04 }, roughness: .95 },
  { id: 'hat-006-visor', name: 'Sports visor', kind: 'visor', cut: { front: 3.39, side: 3.33, back: 3.28 }, pad: { edge: .03, crown: .03 }, roughness: .9 },
  { id: 'hat-007-bobble-hat', name: 'Bobble hat', kind: 'bobble', cut: { front: 3.385, side: 3.25, back: 3.2 }, pad: { edge: .024, crown: .06 }, roughness: .99 },
  { id: 'hat-008-fisherman-beanie', name: 'Short fisherman beanie', kind: 'beanie', cut: { front: 3.44, side: 3.36, back: 3.28 }, pad: { edge: .02, crown: .03 }, roughness: .99 },
  { id: 'hat-009-bell-hat', name: 'Bell-crown hat', kind: 'bell', cut: { front: 3.37, side: 3.33, back: 3.30 }, pad: { edge: .03, crown: .075 }, roughness: .98 },
  { id: 'hat-010-camp-cap', name: 'Five-panel camp cap', kind: 'camp', cut: { front: 3.37, side: 3.32, back: 3.285 }, pad: { edge: .016, crown: .03 }, roughness: .93 },
  { id: 'hat-011-trucker-cap', name: 'Mesh-back trucker cap', kind: 'trucker', cut: { front: 3.36, side: 3.315, back: 3.28 }, pad: { edge: .02, crown: .045 }, roughness: .95 },
]

