import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import type { PatternPanel } from '../clothing/document/types'
import { prepareGameCharacter, exportGameCharacter } from './exportGameCharacter'
import { buildGameStarterGarments, buildFootwearGeometries, skinnedPart, bindFittedGarment } from './exportGameGarments'
import { buildGameGroom } from './gameGroom'
import { createGameAnimations } from './gameAnimations'
import { authorUpstreamDemo } from './gameUpstreamGarment'
import { authorUpstreamTrousers, createGameTrouserDocument } from './gameUpstreamTrousers'
import { authorUpstreamHood } from './gameUpstreamHood'
import { NPC_BOTTOMS, NPC_HATS, NPC_SHOES, NPC_TOPS, type GarmentSlot, type TintSlot } from './npcWardrobeSpecs'
import { armAxis, buildCollarBand, buildMaskOverlay, pruneZeroMorphs, puffGarment } from './npcGarmentTools'
import { greyTexture, packTopAtlas, paintCollar, paintHat, paintShoe, paintTopFabric, paintTrainer, paintTrouserFabric } from './npcFabrics'
import { buildHatGeometry } from './npcHats'
import { buildDressShoe, buildTrainer, isTrainerStyle } from './npcDressShoes'

/**
 * NPC wardrobe export: ONE GLB holding the approved body regions, head, eyes,
 * groom and in-place clips, plus a garment library with one mesh set per garment
 * base. Every garment material is white with a greyscale fabric map; the game
 * tints materials per NPC. All cloth simulation happens here, offline.
 */
type GarmentBinding = { slot: GarmentSlot; meshes: string[]; hides: string[]; tint: Record<string, TintSlot>; layer?: number; compatibleUnder?: string[] }

const params = new URLSearchParams(location.search)
const only = params.get('only')?.split(',').filter(Boolean)
const budget = Math.min(600000, Math.max(20000, Number(params.get('budget')) || 240000))
// Player close-up export: a finer render embedding (and optionally the ultra solver) for the same patterns.
const detail = Math.min(40, Math.max(6, Number(params.get('detail')) || 12))
const quality = params.get('quality') === 'ultra' ? 'ultra' as const : 'high' as const
// Player close-ups cut closer: 0 keeps each top's authored ease, 1 removes it.
const fit = Math.min(1, Math.max(0, Number(params.get('fit')) || 0))
const want = (id: string) => !only || only.some(prefix => id.startsWith(prefix))
const statusLine = (text: string) => { document.querySelector('#status')!.textContent = text; console.info('NPC_STAGE', text) }

async function build() {
  const started = performance.now()
  const base = import.meta.env.BASE_URL
  const decoder = new DRACOLoader().setDecoderPath(`${base}node_modules/three/examples/jsm/libs/draco/gltf/`)
  const source = await new GLTFLoader().setDRACOLoader(decoder).loadAsync(`${base}human5.glb`)
  const prepared = await prepareGameCharacter(source.scene, { textureBaseUrl: base })
  const { root, body, head } = prepared
  const starter = buildGameStarterGarments(body)
  for (const mesh of starter.garments) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose() }
  const arm = armAxis(body)
  const garments: THREE.SkinnedMesh[] = []
  const bindings: Record<string, GarmentBinding> = {}
  const reports: Record<string, unknown> = {}
  const timings: Record<string, number> = {}
  const material = (name: string, map: THREE.Texture | null, roughness: number, alphaTest = 0) => {
    const result = new THREE.MeshStandardMaterial({ name, color: 0xffffff, map, roughness, metalness: 0, side: THREE.DoubleSide, alphaTest })
    return result
  }
  const add = (mesh: THREE.SkinnedMesh, source: string) => { mesh.userData.garmentAuthoring = { source, runtimeCloth: false, tintNeutral: true }; garments.push(mesh); return mesh.name }
  const timed = async <T>(label: string, run: () => Promise<T> | T) => { const t = performance.now(); statusLine(`${label}…`); const value = await run(); timings[label] = Math.round(performance.now() - t); return value }

  // ---- Footwear (also the collision envelope for trouser hems) ----
  const shoeMeshes = new Map<string, THREE.SkinnedMesh[]>()
  for (const spec of NPC_SHOES) {
    if (!want(spec.id) && spec.id !== 'sho-002-runner') continue
    statusLine(`${spec.id}…`)
    if (spec.style === 'derby' || spec.style === 'loafer') {
      // Leather shoes on a last, with a dark sock above the low top line (npcDressShoes).
      const built = buildDressShoe(body, spec.style)
      const maps = paintShoe(spec.style, `NPC-${spec.id}`)
      const upperMesh = skinnedPart(body, `NPC-${spec.id}`, built.upper, material(`NPC-${spec.id}-main`, maps.upper, spec.roughness))
      const soleMesh = skinnedPart(body, `NPC-${spec.id}-sole`, built.sole, material(`NPC-${spec.id}-sole`, maps.sole, .7))
      const sockMaterial = material(`NPC-${spec.id}-sock`, null, .95); sockMaterial.color.set(0x1d1e22)
      const sockMesh = skinnedPart(body, `NPC-${spec.id}-sock`, built.sock!, sockMaterial)
      shoeMeshes.set(spec.id, [upperMesh, soleMesh, sockMesh])
      if (!want(spec.id)) continue
      add(upperMesh, `Leather shoe on a last (${spec.style})`); add(soleMesh, `Welted sole and stacked heel (${spec.style})`); add(sockMesh, 'Dress sock')
      bindings[spec.id] = { slot: 'shoes', meshes: [upperMesh.name, soleMesh.name, sockMesh.name], hides: ['body-covered-shoes'], tint: { [`NPC-${spec.id}-main`]: 'main', [`NPC-${spec.id}-sole`]: 'sole' } }
      continue
    }
    if (isTrainerStyle(spec.style)) {
      // Trainers on the same last, measured off side-on photos (npcDressShoes), with a white sports sock.
      const built = buildTrainer(body, spec.style)
      const maps = paintTrainer(spec.style, `NPC-${spec.id}`)
      const upperMesh = skinnedPart(body, `NPC-${spec.id}`, built.upper, material(`NPC-${spec.id}-main`, maps.upper, spec.roughness))
      const soleMesh = skinnedPart(body, `NPC-${spec.id}-sole`, built.sole, material(`NPC-${spec.id}-sole`, maps.sole, .85))
      const parts = [upperMesh, soleMesh]
      if (built.sock) {
        const sockMaterial = material(`NPC-${spec.id}-sock`, null, .97); sockMaterial.color.set(0xe6e6e1)
        parts.push(skinnedPart(body, `NPC-${spec.id}-sock`, built.sock, sockMaterial))
      }
      shoeMeshes.set(spec.id, parts)
      if (!want(spec.id)) continue
      add(upperMesh, `Trainer upper on a last (${spec.style})`); add(soleMesh, `Cupsole/midsole (${spec.style})`); if (parts[2]) add(parts[2], 'Sports sock')
      bindings[spec.id] = { slot: 'shoes', meshes: parts.map(m => m.name), hides: ['body-covered-shoes'], tint: { [`NPC-${spec.id}-main`]: 'main', [`NPC-${spec.id}-sole`]: 'sole' } }
      continue
    }
    const [upper, sole] = buildFootwearGeometries(body, spec.shape)
    // Cylindrical sole UVs (v = height) so the tread and midsole bands read from the side.
    const sp = sole.getAttribute('position'), suv = sole.getAttribute('uv')
    let minY = Infinity, maxY = -Infinity
    for (let i = 0; i < sp.count; i++) { minY = Math.min(minY, sp.getY(i)); maxY = Math.max(maxY, sp.getY(i)) }
    const ring = spec.shape.sides
    for (let i = 0; i < sp.count; i++) suv.setXY(i, (i % ring) / ring, (sp.getY(i) - minY) / Math.max(1e-6, maxY - minY))
    const maps = paintShoe(spec.style, `NPC-${spec.id}`)
    const upperMesh = skinnedPart(body, `NPC-${spec.id}`, upper, material(`NPC-${spec.id}-main`, maps.upper, spec.roughness))
    const soleMesh = skinnedPart(body, `NPC-${spec.id}-sole`, sole, material(`NPC-${spec.id}-sole`, maps.sole, .9))
    shoeMeshes.set(spec.id, [upperMesh, soleMesh])
    if (!want(spec.id)) continue
    add(upperMesh, `Foot-bound lofted footwear (${spec.style})`); add(soleMesh, `Foot-bound lofted sole (${spec.style})`)
    bindings[spec.id] = { slot: 'shoes', meshes: [upperMesh.name, soleMesh.name], hides: ['body-covered-shoes'], tint: { [`NPC-${spec.id}-main`]: 'main', [`NPC-${spec.id}-sole`]: 'sole' } }
  }
  // Trouser hems drape onto a low trainer (the runner on its last), resting on it (6 mm, not the skin's 2.2 cm). The high-tops' shafts hug the leg, so a
  // hem falls round them; draping on the shaft held every hem up off the shoe.
  const shoeLayers = ['sho-002-runner'].flatMap(id => shoeMeshes.get(id) ?? [])

  // ---- Trousers: four-panel pattern, original compiler/solver ----
  let straightJeans: THREE.SkinnedMesh | undefined
  const needTops = NPC_TOPS.some(spec => want(spec.id))
  for (const spec of NPC_BOTTOMS) {
    if (!want(spec.id) && !(needTops && spec.id === 'bot-002-straight-jeans')) continue
    const authored = await timed(spec.id, () => authorUpstreamTrousers(root, body, head, { outline: spec.outline, renderSubdivisions: detail, quality, underLayers: shoeLayers, maxAuthoringMs: budget }))
    reports[spec.id] = authored.report
    const document = createGameTrouserDocument(spec.outline)
    const fabric = paintTrouserFabric(authored.geometry, document.panels, spec.fabric, `NPC-${spec.id}`)
    const mesh = skinnedPart(body, `NPC-${spec.id}`, authored.geometry, material(`NPC-${spec.id}-main`, fabric.map, spec.roughness))
    if (spec.id === 'bot-002-straight-jeans') straightJeans = mesh
    if (!want(spec.id)) continue
    const meshes = [add(mesh, 'Four-panel trouser pattern → original compiler, XPBD sewing solver, render embedding')]
    const tint: Record<string, TintSlot> = { [`NPC-${spec.id}-main`]: 'main' }
    for (const [suffix, overlay, slot] of [['trim', fabric.trim, 'trim'], ['pockets', fabric.pockets, 'main']] as const) {
      if (!overlay) continue
      const geometry = buildMaskOverlay(authored.geometry, overlay.mask, suffix === 'pockets' ? .016 : .004, 'bottom', arm)
      if (!geometry) continue
      const name = `NPC-${spec.id}-${suffix}`
      meshes.push(add(skinnedPart(body, name, geometry, material(name, overlay.map, spec.roughness, .5)), `Alpha-masked ${suffix} overlay on the sewn trouser surface`))
      tint[name] = slot
    }
    bindings[spec.id] = { slot: 'bottom', meshes, hides: ['body-covered-bottom'], tint }
  }

  // ---- Tops and outerwear: data-driven demo pattern edits ----
  const drapes = new Map<string, { geometry: THREE.BufferGeometry; hood?: THREE.BufferGeometry; panels: Record<string, PatternPanel> }>()
  for (const spec of NPC_TOPS) {
    if (!want(spec.id)) continue
    if (!straightJeans) throw new Error('Tops are authored over the straight jeans layer')
    let drape = spec.sharesGeometryWith ? drapes.get(spec.sharesGeometryWith) : undefined
    if (spec.sharesGeometryWith && !drape) throw new Error(`${spec.id} shares geometry with ${spec.sharesGeometryWith}, which was not authored`)
    if (!drape) {
      // A closer cut (fit) can leave a hooded top's collar too wide for its hood: that top keeps its authored cut.
      const author = async (cut: number) => {
        const authored = await timed(spec.id, () => authorUpstreamDemo(root, body, head, { fitToTorso: true, liftSleeves: true, casualEase: true, variant: spec.variant, pattern: spec.pattern, underLayers: [straightJeans!], renderSubdivisions: detail, quality, fit: cut, maxAuthoringMs: budget }))
        let hood: THREE.BufferGeometry | undefined
        if (spec.hood) {
          const probe = skinnedPart(body, `${spec.id}-hood-probe`, authored.geometry, new THREE.MeshStandardMaterial())
          try {
            const fitted = await timed(`${spec.id}-hood`, () => authorUpstreamHood(root, body, head, probe, [], { maxAuthoringMs: budget }))
            reports[`${spec.id}-hood`] = fitted.report; hood = fitted.geometry
          } finally { (probe.material as THREE.Material).dispose() }
        }
        return { authored, hood }
      }
      let result: Awaited<ReturnType<typeof author>>
      try { result = await author(fit) } catch (error) {
        if (!fit || !spec.hood) throw error
        statusLine(`${spec.id}: authored cut (${String(error).slice(0, 80)})`)
        result = await author(0)
      }
      const { authored, hood } = result
      reports[spec.id] = authored.report
      const panels = authored.report.placements as Record<string, PatternPanel>
      if (spec.puff) puffGarment(authored.geometry, spec.puff, arm)
      packTopAtlas(authored.geometry)
      drape = { geometry: authored.geometry, hood, panels }
      drapes.set(spec.id, drape)
    }
    const fabric = paintTopFabric(drape.panels, spec.fabric, `NPC-${spec.id}`)
    const mainName = `NPC-${spec.id}-main`
    const mesh = skinnedPart(body, `NPC-${spec.id}`, drape.geometry, material(mainName, fabric.map, spec.roughness))
    const meshes = [add(mesh, spec.sharesGeometryWith ? `Same sewn cut as ${spec.sharesGeometryWith}; distinct construction map` : 'Original demo T-shirt panels with data-driven TopPattern edits → compiler, XPBD sewing solver, render embedding')]
    const tint: Record<string, TintSlot> = { [mainName]: 'main' }
    if (drape.hood) {
      const name = `NPC-${spec.id}-hood`
      const hoodMap = greyTexture(`${name}-fabric`, 128, 128, (x, y) => (238 + ((x * 7 + y * 13) % 5) - 2) * (y > 122 ? .86 : 1))
      meshes.push(add(skinnedPart(body, name, drape.hood, material(name, hoodMap, spec.roughness)), 'Two-panel hood sewn by the original solver to the actual collar'))
      tint[name] = 'main'
    }
    if (spec.collar) {
      const name = `NPC-${spec.id}-collar`
      const collar = buildCollarBand(drape.geometry, spec.collar)
      meshes.push(add(skinnedPart(body, name, collar, material(name, paintCollar(spec.collar, name, !!spec.fabric.trim?.collarTipping), spec.roughness)), 'Collar band grown from the sewn neckline loop, sharing its rig and correctives'))
      tint[name] = 'main'
      reports[`${spec.id}-collar`] = collar.userData.collar
    }
    if (fabric.trim) {
      const name = `NPC-${spec.id}-trim`
      const overlay = buildMaskOverlay(drape.geometry, fabric.trim.mask, .004, 'top', arm)
      if (overlay) { meshes.push(add(skinnedPart(body, name, overlay, material(name, fabric.trim.map, spec.roughness, .5)), 'Alpha-masked contrast trim overlay on the sewn surface')); tint[name] = 'trim' }
    }
    bindings[spec.id] = { slot: spec.slot, meshes, hides: spec.longSleeves ? ['body-covered-top', 'body-covered-sleeves'] : ['body-covered-top'], tint, layer: spec.slot === 'outer' ? 2 : 1 }
  }
  const topIds = NPC_TOPS.filter(spec => spec.slot === 'top' && bindings[spec.id]).map(spec => spec.id)
  for (const spec of NPC_TOPS) if (spec.slot === 'outer' && bindings[spec.id]) bindings[spec.id].compatibleUnder = topIds

  // ---- Groom and hats ----
  statusLine('groom…')
  const groom = buildGameGroom(head)
  const hairMeshes = [...new Set(Object.values(groom.controls.hair.choices).flat())]
  const hatMetrics: Record<string, unknown> = {}
  for (const spec of NPC_HATS) {
    if (!want(spec.id)) continue
    statusLine(`${spec.id}…`)
    const built = buildHatGeometry(head, spec)
    hatMetrics[spec.id] = built.metrics
    const name = `NPC-${spec.id}`
    const mesh = bindFittedGarment(head, built.geometry, name, material(`${name}-main`, paintHat(spec.kind, name), spec.roughness), 8)
    built.geometry.dispose()
    add(mesh, `Head-fitted ${spec.kind} dome (rays to the actual head surface + clearance)`)
    // An open-crown visor keeps the scalp-tight base layer; every other hat hides the whole groom.
    bindings[spec.id] = { slot: 'hat', meshes: [name], hides: spec.kind === 'visor' ? hairMeshes.filter(mesh => !/-base$/.test(mesh)) : hairMeshes, tint: { [`${name}-main`]: 'main' } }
  }

  statusLine('finalize…')
  // ---- Finalize: drop all-zero correctives once per shared geometry ----
  const pruned = new Map<THREE.BufferGeometry, { dictionary: Record<string, number>; dropped: string[] }>()
  for (const mesh of garments) {
    const done = pruned.get(mesh.geometry)
    if (done) { mesh.morphTargetDictionary = { ...done.dictionary }; mesh.morphTargetInfluences = Object.keys(done.dictionary).map(() => 0); continue }
    const dropped = pruneZeroMorphs(mesh)
    pruned.set(mesh.geometry, { dictionary: { ...mesh.morphTargetDictionary! }, dropped })
  }
  const regionNames = new Set(starter.bodyRegions.map(mesh => mesh.name))
  const meshNames = new Set(garments.map(mesh => mesh.name))
  const triangles = (mesh: THREE.Mesh) => (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3
  const perGarment: Record<string, { triangles: number; meshes: number }> = {}
  for (const [id, binding] of Object.entries(bindings)) {
    for (const name of binding.meshes) if (!meshNames.has(name)) throw new Error(`${id} lists missing mesh ${name}`)
    for (const name of binding.hides) if (!regionNames.has(name) && !hairMeshes.includes(name)) throw new Error(`${id} hides unknown mesh ${name}`)
    for (const name of Object.keys(binding.tint)) if (!garments.some(mesh => binding.meshes.includes(mesh.name) && (mesh.material as THREE.Material).name === name)) throw new Error(`${id} tints unknown material ${name}`)
    perGarment[id] = { triangles: binding.meshes.reduce((sum, name) => sum + triangles(garments.find(mesh => mesh.name === name)!), 0), meshes: binding.meshes.length }
  }
  const materialNames = garments.map(mesh => (mesh.material as THREE.Material).name)
  if (new Set(materialNames).size !== materialNames.length) throw new Error('Garment material names must be unique')

  body.parent!.add(...starter.bodyRegions, ...garments)
  body.removeFromParent()
  prepared.controls.build.mesh = 'body-exposed'
  head.parent!.add(...groom.meshes)
  const animations = createGameAnimations(root)
  statusLine('Exporting GLB…')
  const binary = await exportGameCharacter(root, { animations })
  decoder.dispose()
  const manifest = {
    url: '/assets/npc/npc-wardrobe.glb',
    permissionRecord: 'User-relayed owner permission: “yes it is open source and you can use it for your app”; fork github.com/A7DC/vibe-human; see docs/character-integration.md',
    controls: { ...prepared.controls, ...groom.controls },
    animations: Object.fromEntries(animations.map(clip => [clip.name, clip.name])),
    garments: bindings,
  }
  const metrics = { ...prepared.metrics, bytes: binary.byteLength, exportMs: Math.round(performance.now() - started), timings, perGarment, garmentMeshes: garments.length, bodyRegions: [...regionNames], groom: groom.stats, hats: hatMetrics, droppedMorphs: [...new Set([...pruned.values()].flatMap(entry => entry.dropped))], budgetMs: budget, only: only ?? null }
  // Player close-up files: one GLB per sewn garment (its meshes and the armature only),
  // loaded by the game when the player wears that piece.
  const splits: Record<string, ArrayBuffer> = {}
  if (params.get('split')) {
    const all: THREE.Mesh[] = []
    root.traverse(object => { if ((object as THREE.Mesh).isMesh) all.push(object as THREE.Mesh) })
    for (const [id, binding] of Object.entries(bindings)) {
      // Crowd shoes and hats need no close-ups; asked for by name (--only) they get their own file (player-only pieces).
      if ((binding.slot === 'shoes' || binding.slot === 'hat') && !only) continue
      const keep = new Set(binding.meshes)
      const detached = all.filter(mesh => !keep.has(mesh.name)).map(mesh => ({ mesh, parent: mesh.parent! }))
      for (const { mesh } of detached) mesh.removeFromParent()
      try {
        statusLine(`split ${id}…`)
        const part = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false, trs: true, animations: [], maxTextureSize: 512 })
        if (!(part instanceof ArrayBuffer)) throw new Error(`Expected binary GLB for ${id}`)
        splits[id] = part
      } finally { for (const { mesh, parent } of detached) parent.add(mesh) }
    }
  }
  const result = { binary, manifest, authoringReport: reports, metrics, splits }
  Object.assign(window, { gameExport: result })
  statusLine(JSON.stringify({ bytes: binary.byteLength, exportMs: metrics.exportMs, garments: Object.keys(bindings).length }))
  for (const [label, id, filename, blob] of [
    ['Download NPC wardrobe', 'download-glb', 'npc-wardrobe.glb', new Blob([binary], { type: 'model/gltf-binary' })],
    ['Download manifest', 'download-manifest', 'npc-manifest.json', new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' })],
  ] as const) {
    const link = document.createElement('a'); link.textContent = label; link.download = filename; link.id = id
    link.href = URL.createObjectURL(blob); link.style.margin = '16px'; document.body.appendChild(link)
  }
}
build().catch(error => { Object.assign(window, { gameExportError: String(error.stack ?? error) }); statusLine(String(error)) })
