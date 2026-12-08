import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/** Inspection renderer for the exported NPC wardrobe GLB. Shows one garment on
 * the body with a neutral base outfit, at build −1/0/+1, idle and mid-stride
 * walk, using the same runtime rules the game uses: hide listed body regions,
 * tint white materials, drive mass morphs. Exposes window.npcView for capture. */
type Binding = { slot: string; meshes: string[]; hides: string[]; tint: Record<string, 'main' | 'trim' | 'sole'>; layer?: number }
type Manifest = { garments: Record<string, Binding>; controls: { hair: { choices: Record<string, string[]> }; facialHair: { choices: Record<string, string[]> } } }
type Shot = { name: string; id: string; build: number; pose: 'idle' | 'walk'; view: 'front' | 'back34' | 'front34' | 'closeFront' | 'closeBack34' | 'side'; width: number; height: number }

const BASE: Record<string, string> = { top: 'top-001-tee', bottom: 'bot-002-straight-jeans', shoes: 'sho-001-classic-trainer' }
// Demo colourways only (the game picks its own); chosen from the 2001 estate reference sheet.
const COLOURS: Record<string, { main: number; trim?: number; sole?: number }> = {
  'top-001-tee': { main: 0xd9d6cf }, 'top-002-oversized-tee': { main: 0x2b3245 }, 'top-003-polo': { main: 0x1f2a48 },
  'top-004-hoodie': { main: 0x8d9094 }, 'top-005-zip-hoodie': { main: 0x26324f }, 'top-006-crewneck': { main: 0x6b6f72 },
  'out-001-puffer': { main: 0x1b1d22 }, 'out-002-track-jacket': { main: 0x1d2b52, trim: 0xe8e6df }, 'out-003-harrington': { main: 0xcfc6ac }, 'out-004-work-fleece': { main: 0x34422f },
  'bot-001-baggy-jeans': { main: 0x34466e }, 'bot-002-straight-jeans': { main: 0x3a4a72 }, 'bot-003-tracksuit-bottoms': { main: 0x9a9da1, trim: 0x1d2440 }, 'bot-004-cargo-trousers': { main: 0x4a5236 }, 'bot-005-bootcut-jeans': { main: 0x2c3a5c },
  'sho-001-classic-trainer': { main: 0xf2f1ec, sole: 0xf0efe8 }, 'sho-002-runner': { main: 0xb8bcc2, sole: 0xe9e9e6 }, 'sho-003-skate-shoe': { main: 0x24262b, sole: 0xeeeae0 }, 'sho-004-high-top': { main: 0xeeeeea, sole: 0xe2dfd4 },
  'hat-001-cap': { main: 0x1c2233 }, 'hat-002-beanie': { main: 0x22252a }, 'hat-003-bucket': { main: 0x1f2740 },
  // JB Sports range: one of each shop design so trims and colour blocks read in captures.
  'out-005-shell-suit-jacket': { main: 0x1f6f78, trim: 0x4a2f6b }, 'out-006-funnel-track-top': { main: 0x1c1c1e, trim: 0xe6e4dd }, 'out-007-piped-track-jacket': { main: 0x1f2b45, trim: 0x982a2b },
  'out-008-retro-track-top': { main: 0x5b1f2a, trim: 0xd6cdb5 }, 'out-009-cagoule': { main: 0xd4661f }, 'out-010-hooded-track-top': { main: 0x1c1c1e, trim: 0xe6e4dd },
  'out-011-oversized-track-jacket': { main: 0xe6e4dd, trim: 0x28489a }, 'out-012-drill-top': { main: 0x1f2b45, trim: 0x8db0d4 },
  'bot-006-shell-suit-bottoms': { main: 0x1f6f78, trim: 0x4a2f6b }, 'bot-007-open-hem-track-pants': { main: 0x1c1c1e, trim: 0xe6e4dd }, 'bot-008-popper-pants': { main: 0x28489a, trim: 0xe6e4dd },
  'bot-009-slim-joggers': { main: 0x9b9b98 }, 'bot-010-baggy-joggers': { main: 0x1c1c1e, trim: 0xe6e4dd }, 'bot-011-drill-pants': { main: 0x1f2b45, trim: 0x8db0d4 },
  'top-007-oversized-hoodie': { main: 0x4a5032 }, 'top-008-two-tone-hoodie': { main: 0x1f2b45, trim: 0x9b9b98 }, 'top-009-hoop-hoodie': { main: 0x9b9b98, trim: 0x1f2b45 },
  'top-010-quarter-zip-sweat': { main: 0xb4a888 }, 'top-011-cropped-hoodie': { main: 0x8db0d4 }, 'top-012-polar-zip-hoodie': { main: 0x28489a }, 'top-013-raglan-hoodie': { main: 0x9b9b98, trim: 0x1c1c1e },
  'sho-005-bubble-runner': { main: 0xb9bab6, sole: 0xe6e4dd }, 'sho-006-terrace-trainer': { main: 0x28489a, sole: 0xb98a52 }, 'sho-007-work-boot': { main: 0xa98352, sole: 0x4a3428 },
  'sho-008-court-classic': { main: 0xe6e4dd, sole: 0xb98a52 }, 'sho-009-plimsoll': { main: 0x1f2b45, sole: 0xe6e4dd }, 'sho-010-trail-runner': { main: 0x3b3c40, sole: 0xd4661f },
  'sho-011-tech-runner': { main: 0x1c1c1e, sole: 0xe6e4dd }, 'sho-012-basketball-mid': { main: 0xe6e4dd, sole: 0x982a2b }, 'sho-013-chunky-skate': { main: 0x9b9b98, sole: 0xb98a52 },
  'hat-004-flat-peak': { main: 0x1c1c1e }, 'hat-005-reversed-cap': { main: 0x982a2b }, 'hat-006-visor': { main: 0xe6e4dd }, 'hat-007-bobble-hat': { main: 0x5b1f2a },
  'hat-008-fisherman-beanie': { main: 0xd4661f }, 'hat-009-bell-hat': { main: 0xd6cdb5 }, 'hat-010-camp-cap': { main: 0x4a5032 }, 'hat-011-trucker-cap': { main: 0x28489a },
}

async function main() {
  const params = new URLSearchParams(location.search)
  const manifest = await (await fetch(params.get('manifest')!)).json() as Manifest
  const gltf = await new GLTFLoader().loadAsync(params.get('glb')!)
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = true
  document.body.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x8f9399)
  scene.add(new THREE.HemisphereLight(0xe6ebf2, 0x5d5850, 1.6))
  const key = new THREE.DirectionalLight(0xfff4e6, 2.2); key.position.set(-2.5, 4, -3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 2.2, bottom: -.2 }); scene.add(key)
  const rim = new THREE.DirectionalLight(0xcfd8ff, 1.0); rim.position.set(2.5, 3, 3); scene.add(rim)
  const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 48), new THREE.MeshStandardMaterial({ color: 0x77736d, roughness: 1 }))
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor)
  const character = gltf.scene
  scene.add(character)
  const meshes = new Map<string, THREE.Mesh>()
  character.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.isMesh) { meshes.set(mesh.name, mesh); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false } })
  const materials = new Map<string, THREE.MeshStandardMaterial>()
  for (const mesh of meshes.values()) for (const material of [mesh.material].flat() as THREE.MeshStandardMaterial[]) materials.set(material.name, material)
  materials.get('GameSkinBody')?.color.set(0xc79a7c); materials.get('GameSkinHead')?.color.set(0xc79a7c)
  for (const name of ['GameHair', 'GameHairCards', 'GameStubble', 'GameBeard', 'GameSidepart']) materials.get(name)?.color.set(0x2a1f18)
  const mixer = new THREE.AnimationMixer(character)
  const clips = Object.fromEntries(gltf.animations.map(clip => [clip.name, clip]))
  const camera = new THREE.PerspectiveCamera(28, 2 / 3, .05, 50)
  const garmentMeshes = new Set(Object.values(manifest.garments).flatMap(binding => binding.meshes))
  const hairChoice = manifest.controls.hair.choices.crop ?? []
  const allHair = new Set(Object.values(manifest.controls.hair.choices).flat())
  const allFacial = new Set(Object.values(manifest.controls.facialHair.choices).flat())

  const outfitFor = (id: string) => {
    const binding = manifest.garments[id]
    const outfit: Record<string, string> = { ...BASE }
    if (!binding) return outfit
    outfit[binding.slot] = id
    // Closed outerwear replaces the visible top (documented manifest contract).
    if (binding.slot === 'outer') delete outfit.top
    return outfit
  }
  const apply = (id: string, build: number) => {
    const outfit = outfitFor(id), hidden = new Set<string>()
    for (const mesh of meshes.values()) if (garmentMeshes.has(mesh.name)) mesh.visible = false
    for (const mesh of meshes.values()) if (allHair.has(mesh.name) || allFacial.has(mesh.name)) mesh.visible = hairChoice.includes(mesh.name)
    for (const garment of Object.values(outfit)) {
      const binding = manifest.garments[garment]; if (!binding) continue
      for (const name of binding.meshes) { const mesh = meshes.get(name); if (mesh) mesh.visible = true }
      for (const name of binding.hides) hidden.add(name)
      const colours = COLOURS[garment] ?? { main: 0xbbbbbb }
      for (const [material, slot] of Object.entries(binding.tint)) materials.get(material)?.color.set(colours[slot] ?? colours.main)
    }
    for (const name of hidden) { const mesh = meshes.get(name); if (mesh) mesh.visible = false }
    for (const mesh of meshes.values()) {
      const dictionary = mesh.morphTargetDictionary, influences = mesh.morphTargetInfluences
      if (!dictionary || !influences) continue
      influences.fill(0)
      if (dictionary['id.body.global.mass.pos'] !== undefined) influences[dictionary['id.body.global.mass.pos']] = Math.max(0, build)
      if (dictionary['id.body.global.mass.neg'] !== undefined) influences[dictionary['id.body.global.mass.neg']] = Math.max(0, -build)
    }
  }
  const pose = (name: 'idle' | 'walk') => {
    mixer.stopAllAction()
    const clip = clips[name] ?? clips.idle
    const action = mixer.clipAction(clip); action.reset().play()
    mixer.setTime(name === 'walk' ? clip.duration * .25 : clip.duration * .1)
    character.updateMatrixWorld(true)
  }
  const frame = (id: string, view: Shot['view']) => {
    const slot = manifest.garments[id]?.slot
    // Character faces -Z. Full-body framing unless a close-up of the garment's region.
    let target = new THREE.Vector3(0, .9, 0), distance = 4.6
    if (view === 'closeFront' || view === 'closeBack34') {
      if (slot === 'hat') { target = new THREE.Vector3(0, 1.66, 0); distance = 1.25 }
      else if (slot === 'shoes') { target = new THREE.Vector3(0, .12, 0); distance = 1.5 }
      else if (slot === 'bottom') { target = new THREE.Vector3(0, .62, 0); distance = 2.9 }
      else { target = new THREE.Vector3(0, 1.28, 0); distance = 2.2 }
    }
    const angle = { front: 0, front34: -.65, back34: Math.PI - .7, closeFront: -.35, closeBack34: Math.PI - .7, side: -Math.PI / 2 }[view]
    const elevation = slot === 'shoes' && view.startsWith('close') ? .5 : view.startsWith('close') ? .12 : .08
    camera.position.set(target.x + Math.sin(angle) * -distance * Math.cos(elevation), target.y + distance * Math.sin(elevation), target.z - Math.cos(angle) * distance * Math.cos(elevation))
    camera.lookAt(target)
  }
  const shotsFor = (id: string): Shot[] => {
    const shots: Shot[] = []
    for (const build of [-1, 0, 1]) for (const view of ['front', 'back34'] as const) shots.push({ name: `${view}_b${build}`, id, build, pose: 'idle', view, width: 600, height: 900 })
    shots.push({ name: 'walk_front34', id, build: 0, pose: 'walk', view: 'front34', width: 600, height: 900 })
    shots.push({ name: 'walk_back34', id, build: 0, pose: 'walk', view: 'back34', width: 600, height: 900 })
    shots.push({ name: 'close_front', id, build: 0, pose: 'idle', view: 'closeFront', width: 700, height: 700 })
    shots.push({ name: 'close_back34', id, build: 0, pose: 'idle', view: 'closeBack34', width: 700, height: 700 })
    shots.push({ name: 'walk_side_b1', id, build: 1, pose: 'walk', view: 'side', width: 600, height: 900 })
    shots.push({ name: 'sheet', id, build: 0, pose: 'idle', view: 'front34', width: 520, height: 780 })
    return shots
  }
  const render = (shot: Shot) => {
    renderer.setSize(shot.width, shot.height, false)
    camera.aspect = shot.width / shot.height; camera.updateProjectionMatrix()
    apply(shot.id, shot.build); pose(shot.pose); frame(shot.id, shot.view)
    renderer.render(scene, camera)
    return renderer.domElement.toDataURL('image/png')
  }
  Object.assign(window, { npcView: { ready: true, shotsFor, render, garments: Object.keys(manifest.garments) } })
  console.info('VIEW ready', Object.keys(manifest.garments).length)
}
main().catch(error => { Object.assign(window, { npcViewError: String(error.stack ?? error) }); console.error(error) })
