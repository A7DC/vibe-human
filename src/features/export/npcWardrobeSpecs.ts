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
  base: 'cotton' | 'pique' | 'fleece' | 'nylon' | 'tricot' | 'twill' | 'polar'
  /** Rib knit band widths (native units) at the neck, cuffs and hem. */
  rib?: { neck?: number; cuff?: number; hem?: number }
  /** Twin-needle turned hems (tee style) on hem and cuff. */
  turnedHem?: boolean
  zip?: 'full' | 'quarter'
  /** Polo placket with buttons. */
  placket?: boolean
  pouch?: 'kangaroo' | 'split'
  /** Horizontal quilted channel spacing (native units), puffer. */
  quilt?: number
  /** Contrast details exported as a separate alpha-masked overlay mesh tinted 'trim'. */
  trim?: { sleeveStripes?: boolean; chestBand?: boolean; collarTipping?: boolean }
  /** Chest welt / patch pocket. */
  chestPocket?: boolean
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
  base: 'denim' | 'jersey' | 'twill'
  /** Rib cuff band at the hem (native units). */
  cuffRib?: number
  /** Denim fade on thighs/knees. */
  fade?: boolean
  /** Side stripe overlay (tinted 'trim'). */
  sideStripe?: boolean
  /** Cargo bellows pockets overlay on the outer thigh (tinted 'main'). */
  cargoPockets?: boolean
  /** Elastic waist instead of belt loops/fly. */
  elasticWaist?: boolean
}
export type TrouserSpec = { id: string; name: string; outline: TrouserOutline; fabric: TrouserFabric; roughness: number }

export type ShoeStyle = 'classic' | 'runner' | 'skate' | 'hightop'
export type ShoeSpec = { id: string; name: string; style: ShoeStyle; shape: FootwearShape; roughness: number }

export type HatSpec = {
  id: string; name: string; kind: 'cap' | 'beanie' | 'bucket'
  /** Lower edge heights (native) at the front, sides and back. */
  cut: { front: number; side: number; back: number }
  /** Clearance from the head surface at the edge and at the crown. */
  pad: { edge: number; crown: number }
  roughness: number
}

const outline = (changes: Partial<TrouserOutline>): TrouserOutline => ({ ...DEFAULT_TROUSER_OUTLINE, ...changes })

export const NPC_TOPS: TopSpec[] = [
  { id: 'top-001-tee', slot: 'top', name: 'Plain tee', variant: 'tshirt', pattern: TOP_PATTERN_PRESETS.tshirt, longSleeves: false, roughness: .96,
    fabric: { base: 'cotton', rib: { neck: .028 }, turnedHem: true } },
  { id: 'top-002-oversized-tee', slot: 'top', name: 'Oversized tee', variant: 'tshirt', longSleeves: false, roughness: .96,
    pattern: { ease: { hemDrop: .30, hemX: 1.62, underarmX: 1.55, shoulderX: 1.10 }, shape: { shoulderOut: .10, underarmDown: .07 }, sleeve: { endX: .98, lift: 0, opening: .40, torsoEase: 1 }, gravityDelay: true },
    fabric: { base: 'cotton', rib: { neck: .03 }, turnedHem: true } },
  { id: 'top-003-polo', slot: 'top', name: 'Polo shirt', variant: 'tshirt', longSleeves: false, roughness: .95,
    pattern: { ...TOP_PATTERN_PRESETS.tshirt, ease: { ...TOP_PATTERN_PRESETS.tshirt.ease, hemDrop: .16 } },
    fabric: { base: 'pique', rib: { cuff: .035 }, turnedHem: true, placket: true, trim: { collarTipping: true } },
    collar: { profile: [[0, 0], [.004, .028], [.0, .052], [.022, .062], [.05, .045], [.075, .02], [.095, -.004]], conformFrom: 4, frontGap: .1, pointLength: 1.35, texture: 'rib' } },
  { id: 'top-004-hoodie', slot: 'top', name: 'Pullover hoodie', variant: 'hoodie', longSleeves: true, roughness: .97, hood: true,
    pattern: { ease: { hemDrop: .22, hemX: 1.50, underarmX: 1.45, shoulderX: 1.12 }, sleeve: { endX: 1.43, lift: .05, opening: .36, torsoEase: 1.16 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { cuff: .05, hem: .06 }, pouch: 'kangaroo' } },
  { id: 'top-005-zip-hoodie', slot: 'top', name: 'Zip hoodie', variant: 'hoodie', longSleeves: true, roughness: .97, hood: true, sharesGeometryWith: 'top-004-hoodie',
    pattern: { ease: { hemDrop: .22, hemX: 1.50, underarmX: 1.45, shoulderX: 1.12 }, sleeve: { endX: 1.43, lift: .05, opening: .36, torsoEase: 1.16 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { cuff: .05, hem: .06 }, zip: 'full', pouch: 'split' } },
  { id: 'top-006-crewneck', slot: 'top', name: 'Crewneck sweatshirt', variant: 'hoodie', longSleeves: true, roughness: .97,
    pattern: { ease: { hemDrop: .17, hemX: 1.38, underarmX: 1.42, shoulderX: 1.10 }, sleeve: { endX: 1.43, lift: .04, opening: .32, torsoEase: 1.08 }, gravityDelay: true },
    fabric: { base: 'fleece', rib: { neck: .045, cuff: .055, hem: .07 } },
    collar: { profile: [[0, 0], [.006, .018], [.0, .032]], texture: 'rib' } },
  { id: 'out-001-puffer', slot: 'outer', name: 'Short boxy puffer', variant: 'jacket', longSleeves: true, roughness: .62, puff: .045,
    pattern: { ease: { hemDrop: .0, hemX: 1.58, underarmX: 1.52, shoulderX: 1.16 }, sleeve: { endX: 1.43, lift: .07, opening: .43, torsoEase: 1.20 }, gravityDelay: true },
    fabric: { base: 'nylon', quilt: .13, zip: 'full', rib: { cuff: .03 } },
    collar: { profile: [[0, 0], [.045, .025], [.062, .085], [.052, .145], [.02, .165], [-.006, .15]], texture: 'quilt' } },
  { id: 'out-002-track-jacket', slot: 'outer', name: 'Track jacket', variant: 'jacket', longSleeves: true, roughness: .55,
    pattern: { ease: { hemDrop: .10, hemX: 1.40, underarmX: 1.45, shoulderX: 1.10 }, sleeve: { endX: 1.43, lift: .045, opening: .33, torsoEase: 1.12 }, gravityDelay: true },
    fabric: { base: 'tricot', zip: 'full', rib: { cuff: .04, hem: .05 }, trim: { sleeveStripes: true, chestBand: true } },
    collar: { profile: [[0, 0], [.012, .045], [.014, .085], [.004, .098], [-.006, .088]], texture: 'rib' } },
  { id: 'out-003-harrington', slot: 'outer', name: 'Harrington jacket', variant: 'jacket', longSleeves: true, roughness: .9,
    pattern: { ease: { hemDrop: .06, hemX: 1.40, underarmX: 1.48, shoulderX: 1.12 }, sleeve: { endX: 1.43, lift: .05, opening: .34, torsoEase: 1.14 }, gravityDelay: true },
    fabric: { base: 'twill', zip: 'full', rib: { cuff: .05, hem: .075 }, sidePockets: true },
    collar: { profile: [[0, 0], [.006, .035], [.0, .06], [.03, .072], [.065, .05], [.095, .02], [.12, -.008]], conformFrom: 4, frontGap: .05, pointLength: 1.25, texture: 'plain' } },
  { id: 'out-004-work-fleece', slot: 'outer', name: 'Quarter-zip work fleece', variant: 'jacket', longSleeves: true, roughness: .99,
    pattern: { ease: { hemDrop: .14, hemX: 1.45, underarmX: 1.45, shoulderX: 1.10 }, sleeve: { endX: 1.43, lift: .045, opening: .33, torsoEase: 1.12 }, gravityDelay: true },
    fabric: { base: 'polar', zip: 'quarter', rib: { cuff: .03, hem: .035 }, chestPocket: true },
    collar: { profile: [[0, 0], [.014, .05], [.012, .10], [.0, .118], [-.012, .105]], texture: 'fleece' } },
]

export const NPC_BOTTOMS: TrouserSpec[] = [
  { id: 'bot-001-baggy-jeans', name: 'Baggy jeans', roughness: .97, fabric: { base: 'denim', fade: true },
    outline: outline({ 'waist-outer': [.41, 2.02], hip: [.62, 1.62], 'outer-knee': [.62, .97], 'hem-outer': [.60, .13], 'hem-inner': [-.09, .13], 'inner-knee': [-.11, .97], crotch: [-.10, 1.34], rise: [-.03, 1.66] }) },
  { id: 'bot-002-straight-jeans', name: 'Straight jeans', roughness: .97, fabric: { base: 'denim', fade: true }, outline: DEFAULT_TROUSER_OUTLINE },
  { id: 'bot-003-tracksuit-bottoms', name: 'Tracksuit bottoms', roughness: .9, fabric: { base: 'jersey', cuffRib: .07, sideStripe: true, elasticWaist: true },
    outline: outline({ hip: [.56, 1.64], 'outer-knee': [.50, .97], 'hem-outer': [.36, .17], 'hem-inner': [-.005, .17], 'inner-knee': [-.06, .97], crotch: [-.08, 1.42] }) },
  { id: 'bot-004-cargo-trousers', name: 'Cargo trousers', roughness: .97, fabric: { base: 'twill', cargoPockets: true },
    outline: outline({ hip: [.58, 1.65], 'outer-knee': [.55, .97], 'hem-outer': [.50, .17], 'hem-inner': [-.05, .17], 'inner-knee': [-.075, .97], crotch: [-.085, 1.44] }) },
  { id: 'bot-005-bootcut-jeans', name: 'Bootcut jeans', roughness: .97, fabric: { base: 'denim', fade: true },
    outline: outline({ 'outer-knee': [.47, .97], 'hem-outer': [.53, .15], 'hem-inner': [-.075, .15], 'inner-knee': [-.045, .97] }) },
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
]

export const NPC_HATS: HatSpec[] = [
  { id: 'hat-001-cap', name: 'Baseball cap', kind: 'cap', cut: { front: 3.4, side: 3.335, back: 3.29 }, pad: { edge: .018, crown: .028 }, roughness: .95 },
  { id: 'hat-002-beanie', name: 'Beanie', kind: 'beanie', cut: { front: 3.41, side: 3.28, back: 3.2 }, pad: { edge: .024, crown: .055 }, roughness: .99 },
  { id: 'hat-003-bucket', name: 'Bucket hat', kind: 'bucket', cut: { front: 3.4, side: 3.365, back: 3.33 }, pad: { edge: .026, crown: .04 }, roughness: .95 },
]
