import * as THREE from 'three'
import { bindFittedGarment } from './exportGameGarments'
import { createDefaultGroomSettings, createDefaultHairMaterialSettings } from '../groom/core/groomAsset'
import { generateGuidesFromScalpSelection } from '../groom/core/guideCurves'
import { generateStrandsFromGuides } from '../groom/core/strandGeneration'
import { buildHairCardMesh } from '../groom/core/hairCardBuilder'
import type { GroomAsset, Vec3Tuple } from '../groom/core/types'

export type GameGroomExport = {
  meshes: THREE.SkinnedMesh[]
  controls: {
    hair: { choices: Record<HairStyle, string[]> }
    facialHair: { choices: Record<FacialStyle, string[]> }
    hairColour: { material: string; materials: string[] }
  }
  stats: { source: string; meshes: number; triangles: number; guides: number; strands: number; cards: number }
}

/** Barber's cuts (sculpted scalp shells, the reference's solid-hair look) beside the original crop/sidepart. */
export const SCULPTED_CUTS = ['buzz', 'fade', 'curtains', 'slick', 'spiky', 'mohawk', 'afro', 'hightop', 'cornrows'] as const
export const SCULPTED_FACIAL = ['goatee', 'moustache'] as const
export type HairStyle = 'crop' | 'shaved' | 'sidepart' | typeof SCULPTED_CUTS[number]
export type FacialStyle = 'none' | 'stubble' | 'beard' | typeof SCULPTED_FACIAL[number]
type Style = 'shaved' | 'crop' | 'sidepart' | 'stubble' | 'beard' | typeof SCULPTED_CUTS[number] | typeof SCULPTED_FACIAL[number]
type Face = { id: number; vertices: number[]; center: THREE.Vector3; normal: THREE.Vector3 }

/** Position clustering is offline authoring: all resulting vertices are rebound
 * to the native head afterwards. The scalp shell carries the haircut silhouette. */
function simplifySurface(source: THREE.BufferGeometry, triangleLimit: number) {
  const sourcePositions=source.getAttribute('position'), sourceIndex=source.index!
  let cell=.012, result=source
  for(let attempt=0;attempt<18;attempt++,cell*=1.22) {
    const groups=new Map<string,{id:number;sum:THREE.Vector3;count:number}>(), remap:number[]=[]
    for(let i=0;i<sourcePositions.count;i++) {
      const p=new THREE.Vector3().fromBufferAttribute(sourcePositions,i)
      const key=`${Math.round(p.x/cell)},${Math.round(p.y/cell)},${Math.round(p.z/cell)}`
      let group=groups.get(key)
      if(!group){group={id:groups.size,sum:new THREE.Vector3(),count:0};groups.set(key,group)}
      group.sum.add(p);group.count++;remap.push(group.id)
    }
    const indices:number[]=[], used=new Set<string>()
    for(let i=0;i<sourceIndex.count;i+=3) {
      const triangle=[remap[sourceIndex.getX(i)],remap[sourceIndex.getX(i+1)],remap[sourceIndex.getX(i+2)]]
      if(new Set(triangle).size<3)continue
      const key=triangle.slice().sort((a,b)=>a-b).join(',')
      if(used.has(key))continue
      used.add(key);indices.push(...triangle)
    }
    if(indices.length/3>triangleLimit&&attempt<17)continue
    const positions=[...groups.values()].flatMap(group=>group.sum.multiplyScalar(1/group.count).toArray())
    result=new THREE.BufferGeometry();result.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));result.setIndex(indices)
    result.computeVertexNormals();source.dispose();break
  }
  return result
}

/** Retain only two representative cards per region, each two curved quads.
 * Upstream cards have duplicated back faces and six length segments; a two-sided
 * material supplies their backs and the short game hair needs only two segments. */
function compactCards(source: THREE.BufferGeometry, count: number) {
  const kept=Math.min(2,count), verticesPerCard=source.getAttribute('position').count/count
  const result=new THREE.BufferGeometry(), indices:number[]=[]
  for(const attributeName of ['position','normal','uv']) {
    const attribute=source.getAttribute(attributeName), values:number[]=[]
    for(let card=0;card<kept;card++) {
      const base=Math.floor((card+.5)*count/kept)*verticesPerCard
      for(const row of [0,3,6])for(const column of [0,2]) {
        const v=base+row*3+column
        values.push(attribute.getX(v),attribute.getY(v))
        if(attribute.itemSize===3)values.push(attribute.getZ(v))
      }
    }
    result.setAttribute(attributeName,new THREE.Float32BufferAttribute(values,attribute.itemSize))
  }
  for(let card=0;card<kept;card++)for(let row=0;row<2;row++) {
    const a=card*6+row*2;indices.push(a,a+1,a+2,a+1,a+3,a+2)
  }
  // Region fitting can make a card as wide as a whole temple. Keep only a
  // narrow ribbon around its guide; the continuous shell supplies coverage.
  const points=result.getAttribute('position')
  for(let i=0;i<points.count;i+=2) {
    const a=new THREE.Vector3().fromBufferAttribute(points,i), b=new THREE.Vector3().fromBufferAttribute(points,i+1)
    const midpoint=a.clone().add(b).multiplyScalar(.5), half=b.clone().sub(a).multiplyScalar(.5)
    half.clampLength(0,.014)
    points.setXYZ(i,...midpoint.clone().sub(half).toArray() as [number,number,number])
    points.setXYZ(i+1,...midpoint.clone().add(half).toArray() as [number,number,number])
  }
  result.setIndex(indices);source.dispose()
  return {geometry:result,cardCount:kept}
}

/** Offline-only authored grooms. Source head, guides and all card vertices stay
 * in native human5 coordinates until the exporter wraps the complete rig. */
export function buildGameGroom(head: THREE.SkinnedMesh): GameGroomExport {
  const source = head.geometry, position = source.getAttribute('position'), index = source.index
  if (!head.skeleton || !source.getAttribute('skinWeight')) throw new Error('Game groom requires the native skinned head')
  // Rest pose only (computeBoundingBox would span the morph targets too).
  const headBounds = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute)
  if (headBounds.max.y < 3.35 || headBounds.max.y > 3.65) throw new Error('Game groom expects unscaled native human5 head geometry')
  if (!source.getAttribute('normal')) source.computeVertexNormals()
  const normal = source.getAttribute('normal')
  const faces: Face[] = []
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const vertices = [0, 1, 2].map(k => index ? index.getX(i + k) : i + k)
    const center = new THREE.Vector3(), outward = new THREE.Vector3()
    for (const v of vertices) { center.add(new THREE.Vector3().fromBufferAttribute(position, v)); outward.add(new THREE.Vector3().fromBufferAttribute(normal, v)) }
    faces.push({ id: i / 3, vertices, center: center.multiplyScalar(1 / 3), normal: outward.normalize() })
  }
  // Native +Z faces forward. The lower hairline wraps around the back while
  // the forehead and ears remain clear; sideburns end above the cheekbones.
  const scalp = faces.filter(({center:p,normal:n}) => {
    const line = p.z > .075 ? 3.34 : p.z > -.035 ? 3.245 : 3.16
    return p.y > line && !(Math.abs(p.x) > .145 && p.y < 3.285 && p.z > -.025) && n.y > -.48
  })
  const beard = faces.filter(({center:p,normal:n}) => p.y > 2.995 + .15 * Math.abs(p.x) && p.y < 3.195 && p.z > .07
    && Math.abs(p.x) < .158 && n.z > .12
    && p.y < 3.035 + .85 * Math.abs(p.x)
    && !(p.y > 3.075 && p.y < 3.135 && Math.abs(p.x) < .072)
    && !(p.y > 3.145 && Math.abs(p.x) < .048))
  if (scalp.length < 20 || beard.length < 10) throw new Error('Native head scalp/beard masks are empty')
  const shellMaterial = new THREE.MeshStandardMaterial({name:'GameHair',color:0x30251e,roughness:1,side:THREE.DoubleSide})
  // A low-resolution neutral comb map stays tintable by the hair-colour
  // control. The part is drawn on the closed scalp shell, never cut from it.
  const combCanvas=document.createElement('canvas');combCanvas.width=256;combCanvas.height=256
  const comb=combCanvas.getContext('2d')!
  comb.fillStyle='#eeeeee';comb.fillRect(0,0,256,256)
  comb.lineCap='round'
  for(let i=0;i<24;i++) {
    const row=30+i*8, part=98+(row-128)*.12
    comb.strokeStyle=i%3===0?'#b8b8b8':'#d0d0d0';comb.lineWidth=1.5
    comb.beginPath();comb.moveTo(part+4,row)
    comb.quadraticCurveTo(157,row-19,251,row+18);comb.stroke()
    comb.beginPath();comb.moveTo(part-4,row)
    comb.quadraticCurveTo(52,row+6,4,row+34);comb.stroke()
  }
  comb.strokeStyle='#888888';comb.lineWidth=4
  comb.beginPath();comb.moveTo(86,30);comb.quadraticCurveTo(98,126,111,230);comb.stroke()
  const combTexture=new THREE.CanvasTexture(combCanvas);combTexture.colorSpace=THREE.SRGBColorSpace
  const sidepartMaterial=new THREE.MeshStandardMaterial({name:'GameSidepart',color:0x30251e,roughness:1,side:THREE.DoubleSide,map:combTexture})
  const stubbleMaterial = new THREE.MeshStandardMaterial({name:'GameStubble',color:0x30251e,roughness:1,side:THREE.DoubleSide,transparent:true,opacity:.24,depthWrite:false})
  // A tiny neutral strand/density map keeps any chosen dye colour, while
  // breaking up the smooth jaw overlay without adding floating hair cards.
  const beardCanvas=document.createElement('canvas');beardCanvas.width=128;beardCanvas.height=128
  const beardContext=beardCanvas.getContext('2d')!,beardPixels=beardContext.createImageData(128,128)
  const noise=(x:number,y:number)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n)}
  for(let y=0;y<128;y++)for(let x=0;x<128;x++) {
    const nativeX=(x+.5)/128*.36-.18,nativeY=3.2-(y+.5)/128*.23
    const upper=3.035+.85*Math.abs(nativeX),lower=2.995+.15*Math.abs(nativeX)
    const edge=THREE.MathUtils.smoothstep(upper-nativeY,0,.016)*THREE.MathUtils.smoothstep(nativeY-lower,0,.010)
    // Curved columns slope from cheeks toward the chin; long correlation in
    // Y reads as short hairs, unlike independent salt-and-pepper pixels.
    const strandX=Math.floor(x+Math.sign(nativeX)*(y-64)*.18)
    const strand=noise(strandX,Math.floor(y/7)),grain=noise(x,y)
    const value=Math.round(255*(.78+.18*strand+.04*grain)),i=(y*128+x)*4
    beardPixels.data[i]=value;beardPixels.data[i+1]=value;beardPixels.data[i+2]=value
    beardPixels.data[i+3]=Math.round(255*edge*(.5+.5*strand))
  }
  beardContext.putImageData(beardPixels,0,0)
  const beardTexture=new THREE.CanvasTexture(beardCanvas);beardTexture.colorSpace=THREE.SRGBColorSpace
  beardTexture.magFilter=THREE.LinearFilter;beardTexture.minFilter=THREE.LinearMipmapLinearFilter
  const beardMaterial = new THREE.MeshStandardMaterial({name:'GameBeard',color:0x30251e,roughness:1,side:THREE.DoubleSide,transparent:true,opacity:.82,depthWrite:false,map:beardTexture})
  // Sculpted cuts fade out over their last centimetre (vertex alpha): a soft hairline, not the head mesh's stepped edge.
  const sculptMaterial = new THREE.MeshStandardMaterial({name:'GameHairSculpt',color:0x30251e,roughness:.82,side:THREE.DoubleSide,map:strandTexture(),vertexColors:true,transparent:true})
  // Clipper-short hair: the scalp shows through (buzz cut, the sides of a fade).
  const buzzMaterial = new THREE.MeshStandardMaterial({name:'GameBuzz',color:0x30251e,roughness:1,side:THREE.DoubleSide,map:strandTexture(),vertexColors:true,transparent:true,opacity:.62,depthWrite:false})
  const cardMaterial = new THREE.MeshStandardMaterial({name:'GameHairCards',color:0x30251e,roughness:1,side:THREE.DoubleSide,alphaTest:.38})
  const meshes: THREE.SkinnedMesh[] = []
  const choices = Object.fromEntries(['shaved','crop','sidepart','stubble','beard',...SCULPTED_CUTS,...SCULPTED_FACIAL].map(style=>[style,[] as string[]])) as Record<Style,string[]>
  const stats = {source:'upstream scalp guides → strandGeneration → hairCardBuilder; native-head skin/morph binding',meshes:0,triangles:0,guides:0,strands:0,cards:0}
  const add = (geometry: THREE.BufferGeometry, name: string, style: Style, material: THREE.Material, sourceVertices?: number[]) => {
    let mesh: THREE.SkinnedMesh
    if(sourceVertices) {
      // Facial hair is a source-surface overlay: preserve exact vertex identity.
      // Decimation followed by nearest-point rebinding can switch jaw vertices
      // to the neck, producing hanging tabs when the head/body morphs shrink.
      const exact=geometry.clone()
      const copy=(attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
        const values:number[]=[]
        for(const v of sourceVertices)for(let c=0;c<attribute.itemSize;c++)values.push(attribute.getComponent(v,c))
        return new THREE.Float32BufferAttribute(values,attribute.itemSize)
      }
      const joints=copy(source.getAttribute('skinIndex'))
      exact.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints.array,4))
      exact.setAttribute('skinWeight',copy(source.getAttribute('skinWeight')))
      exact.morphTargetsRelative=source.morphTargetsRelative
      for(const [attribute,targets] of Object.entries(source.morphAttributes)) {
        exact.morphAttributes[attribute as keyof typeof exact.morphAttributes]=targets.map(target=>{
          const result=copy(target)
          if(attribute==='position'&&!source.morphTargetsRelative)for(let i=0;i<sourceVertices.length;i++) {
            const v=sourceVertices[i]
            result.setXYZ(i,result.getX(i)+geometry.attributes.position.getX(i)-position.getX(v),result.getY(i)+geometry.attributes.position.getY(i)-position.getY(v),result.getZ(i)+geometry.attributes.position.getZ(i)-position.getZ(v))
          }
          return result
        })
      }
      mesh=new THREE.SkinnedMesh(exact,material);mesh.name=name
      mesh.position.copy(head.position);mesh.quaternion.copy(head.quaternion);mesh.scale.copy(head.scale)
      mesh.bindMode=head.bindMode;mesh.bind(head.skeleton,head.bindMatrix.clone());mesh.bindMatrixInverse.copy(head.bindMatrixInverse)
      mesh.morphTargetDictionary={...head.morphTargetDictionary};mesh.morphTargetInfluences=head.morphTargetInfluences?.slice()
      mesh.castShadow=true;mesh.receiveShadow=true
    }else mesh = bindFittedGarment(head,geometry,name,material)
    mesh.visible = style === 'crop'
    mesh.userData.groomAuthoring = {source:'vibe-human groom pipeline',style,runtimeSimulation:false}
    meshes.push(mesh);choices[style].push(name)
    stats.triangles += (geometry.index?.count ?? geometry.getAttribute('position').count) / 3
    geometry.dispose()
  }
  const shell = (selected: Face[], style: Style) => {
    const vertices: number[] = [], mapped = new Map<number,number>(), indices: number[] = []
    for (const face of selected) for (const v of face.vertices) {
      if (!mapped.has(v)) {mapped.set(v,vertices.length);vertices.push(v)}
      indices.push(mapped.get(v)!)
    }
    const points: number[] = [], normals: number[] = []
    for (const v of vertices) {
      const p = new THREE.Vector3().fromBufferAttribute(position,v), n = new THREE.Vector3().fromBufferAttribute(normal,v)
      const crown = THREE.MathUtils.smoothstep(p.y,3.31,3.47)
      const offset = style === 'shaved' ? .004 : style === 'crop' ? .024 + .019 * crown
        : style === 'sidepart' ? .024 + .044 * crown : style === 'stubble' ? .0025 : .0045
      p.addScaledVector(n,offset)
      if(style==='sidepart') {
        // Lift and sweep the long side away from the left-hand part. Preserve
        // the shell clearance so the asymmetric silhouette cannot expose skin.
        const swept=THREE.MathUtils.smoothstep(p.x,-.08,.08)
        p.x+=.038*crown
        p.y+=.044*crown*swept
      }
      points.push(...p.toArray());normals.push(...n.toArray())
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));geometry.setIndex(indices)
    const facial=style==='beard'||style==='stubble'
    const simplified=facial?geometry:simplifySurface(geometry,800)
    if(style==='beard') {
      const uv:number[]=[]
      for(const v of vertices)uv.push((position.getX(v)+.18)/.36,(position.getY(v)-2.97)/.23)
      simplified.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    }
    if(style==='sidepart') {
      const vertices=simplified.getAttribute('position'),uv:number[]=[]
      for(let i=0;i<vertices.count;i++)uv.push((vertices.getX(i)+.24)/.48,(vertices.getZ(i)+.24)/.48)
      simplified.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    }
    add(simplified,`groom-${style}-base`,style,style==='stubble'?stubbleMaterial:style==='beard'?beardMaterial:style==='sidepart'?sidepartMaterial:shellMaterial,facial?vertices:undefined)
  }
  for (const style of ['crop','sidepart','stubble','beard'] as Style[]) {
    const selected = style === 'stubble' || style === 'beard' ? beard : scalp
    shell(selected,style)
    if (style === 'stubble' || style === 'beard') continue
    const settings = {...createDefaultGroomSettings(),guideLength:style==='sidepart'?.038:.025,
      guideSegments:4,strandDensity:.12,clumpStrength:.35,noiseAmplitude:.0008,curlStrength:0,frizzStrength:0,cutRandomness:.08}
    const materialSettings = {...createDefaultHairMaterialSettings(),melanin:0,melaninRedness:0,melaninRandomize:.03,rootDarken:.18}
    const triangleIds = selected.map(face=>face.id)
    const allGuides = generateGuidesFromScalpSelection(head,head.name,triangleIds,settings)
    const guides = allGuides.filter((_,i)=>i%Math.max(1,Math.ceil(allGuides.length/64))===0)
    // Comb the source guides before the existing strand interpolator runs.
    // Five small directional scalp regions stop the card fitter spanning
    // opposite sides of the head with a single sheet.
    for (const guide of guides) {
      const start = new THREE.Vector3(...guide.points[0])
      const face = faces[guide.root.triangleIndex]
      const direction = style === 'sidepart' ? face.normal.clone().multiplyScalar(.48).add(new THREE.Vector3(start.x < -.04 ? -.45 : .8, .13, -.30)).normalize()
        : face.normal.clone().multiplyScalar(.9).add(new THREE.Vector3(.08,.16,-.12)).normalize()
      const length = style === 'sidepart' ? settings.guideLength * (.38 + .62 * THREE.MathUtils.smoothstep(start.y,3.26,3.45)) : settings.guideLength
      guide.points = guide.points.map((_,i) => start.clone().addScaledVector(face.normal,.006)
        .addScaledVector(direction,length*i/(guide.points.length-1)).toArray() as Vec3Tuple)
      guide.length=length
    }
    const asset: GroomAsset = {id:`game-${style}`,name:`Game ${style}`,targetMeshId:head.name,
      scalpMask:{selectedTriangleIndices:triangleIds},guides,settings,material:materialSettings,version:1}
    const strands = generateStrandsFromGuides(asset,head)
    stats.guides += guides.length;stats.strands += strands.length
    const groups = new Map<string,typeof strands>()
    for (const strand of strands) {
      const [x,y,z] = strand.points[0]
      const region = y>3.39 ? 'crown' : Math.abs(x)>.105 ? (x>0?'left':'right') : z<.015?'back':'front'
      const group=groups.get(region)??[];group.push(strand);groups.set(region,group)
    }
    for (const [region,group] of groups) {
      if(region !== 'crown' && region !== 'front')continue
      const cards=buildHairCardMesh(group,0,materialSettings)
      if (!cards.cardCount) {cards.geometry.dispose();cards.atlas.dispose();continue}
      const compact=compactCards(cards.geometry,cards.cardCount)
      stats.cards+=compact.cardCount
      if (!cardMaterial.map) {
        const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256
        canvas.getContext('2d')!.drawImage(cards.atlasCanvas,0,0,512,256)
        const atlas=new THREE.CanvasTexture(canvas);atlas.colorSpace=THREE.SRGBColorSpace
        atlas.magFilter=THREE.NearestFilter;atlas.minFilter=THREE.LinearMipmapLinearFilter
        cardMaterial.map=atlas
      }
      cards.atlas.dispose()
      add(compact.geometry,`groom-${style}-${region}-cards`,style,cardMaterial)
    }
  }
  sculptCuts(head, faces, scalp, beard, add, sculptMaterial, buzzMaterial, beardMaterial)
  stats.meshes=meshes.length
  return {meshes,controls:{hair:{choices:{crop:choices.crop,shaved:choices.shaved,sidepart:choices.sidepart,...Object.fromEntries(SCULPTED_CUTS.map(cut=>[cut,choices[cut]]))} as Record<HairStyle,string[]>},
    facialHair:{choices:{none:[],stubble:choices.stubble,beard:choices.beard,...Object.fromEntries(SCULPTED_FACIAL.map(cut=>[cut,choices[cut]]))} as Record<FacialStyle,string[]>},
    hairColour:{material:'GameHair',materials:['GameHairCards','GameStubble','GameBeard','GameSidepart','GameHairSculpt','GameBuzz']}},stats}
}


/** Neutral strand grooves (tintable): fine lines along v with clumped light/dark bands. */
function strandTexture() {
  const size=256, canvas=document.createElement('canvas');canvas.width=canvas.height=size
  const context=canvas.getContext('2d')!, pixels=context.createImageData(size,size)
  const hash=(x:number,y:number)=>{const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n)}
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    // Strands run along v: columns vary, rows barely (long correlation reads as hair).
    const clump=.5+.5*Math.sin((x/size)*Math.PI*2*18+hash(Math.floor(x/9),0)*6)
    const strand=hash(x,Math.floor(y/40)), groove=Math.pow(clump,.7)
    const value=Math.round(255*(.62+.26*groove+.12*strand)),i=(y*size+x)*4
    pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;pixels.data[i+3]=255
  }
  context.putImageData(pixels,0,0)
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  return texture
}

type Add = (geometry: THREE.BufferGeometry, name: string, style: Style, material: THREE.Material, sourceVertices?: number[]) => void
type Sculpt = {
  /** Faces of the scalp the cut covers. */
  mask: (face: Face) => boolean
  /** Outward offset (native units) at a scalp point; `crown` is 0 at the hairline band, 1 on top. */
  offset: (p: THREE.Vector3, crown: number) => number
  /** Extra displacement after the offset (sweeps, lifts). */
  warp?: (p: THREE.Vector3, n: THREE.Vector3, crown: number) => void
  /** Strand direction for the groove map: 'fall' (down from the crown), 'back' (front to back). */
  flow: 'fall' | 'back'
  /** How far in from the cut's edge the full offset is reached (soft hairline). */
  taper: number
}
const smooth = THREE.MathUtils.smoothstep
/** Periodic-ish 3D value noise for lumpy volume (afro curl clumps). */
const lump = (p: THREE.Vector3, f: number) => Math.sin(p.x*f*1.7+Math.sin(p.y*f))*Math.sin(p.y*f*1.3+1.1)*Math.sin(p.z*f*1.9+Math.sin(p.x*f*.7))

/**
 * The barber's cuts: each a sculpted shell grown from the scalp (offset along
 * the head normal, tapered at the hairline, warped for sweeps and lifts), with
 * a tintable strand-groove map, plus spikes for the spiky and mohawk cuts.
 * Facial cuts are subsets of the beard overlay.
 */
function sculptCuts(head: THREE.SkinnedMesh, faces: Face[], scalp: Face[], beard: Face[], add: Add, hairMaterial: THREE.Material, buzzMaterial: THREE.Material, beardMaterial: THREE.Material) {
  const source=head.geometry, position=source.getAttribute('position'), normal=source.getAttribute('normal')
  // A wider selection than the crop's for cuts that come down the forehead (curtains) or the neck (afro).
  const wide=faces.filter(({center:p,normal:n})=>p.y>3.13+.16*THREE.MathUtils.smoothstep(p.z,-.07,.1)&&!(Math.abs(p.x)>.142&&p.y<3.285&&p.z>-.05&&p.z<.07)&&n.y>-.6)
  // A smooth hairline for the sculpted cuts (the crop's scalp mask steps from the forehead line
  // to the temples, leaving a gap and 'wings' on the forehead): high at the front, lower round
  // the sides and back, clear of the ears.
  const hairline = (p: THREE.Vector3) => 3.165 + .175 * smooth(p.z, -.07, .1) - .02 * smooth(Math.abs(p.x), .08, .15) * smooth(p.z, -.02, .08)
  const clear = (p: THREE.Vector3) => !(Math.abs(p.x) > .135 && p.y < 3.30 && p.z > -.06 && p.z < .07)
  const smoothScalp = faces.filter(({center:p,normal:n}) => p.y > hairline(p) && clear(p) && n.y > -.5)
  const top=(face: Face)=>smoothScalp.includes(face)
  const cuts: Record<typeof SCULPTED_CUTS[number], Sculpt & { faces?: Face[] }> = {
    buzz: { mask: top, offset: () => .006, flow: 'fall', taper: .01 },
    fade: { mask: (face) => top(face) && face.center.y > 3.355, offset: () => .03, flow: 'back', taper: .022,
      warp: (p, _n, crown) => { p.y += .012 * crown * smooth(p.z, -.02, .1) } },
    curtains: { faces: wide, mask: () => true, offset: (p, crown) => (.03 + .03 * crown) * (1 - .55 * Math.exp(-((p.x / .014) ** 2)) * smooth(p.z, .02, .12)), flow: 'fall', taper: .018,
      warp: (p, _n, crown) => { if (p.z > .06) { p.y -= .03 * (1 - crown) * smooth(Math.abs(p.x), .015, .07); p.z += .012 * (1 - crown) } } },
    slick: { mask: top, offset: (_p, crown) => .022 + .03 * crown, flow: 'back', taper: .014,
      warp: (p, _n, crown) => { p.z -= .025 * crown; p.y += .025 * smooth(p.z, .02, .12) * crown } },
    spiky: { mask: top, offset: (_p, crown) => .018 + .012 * crown, flow: 'fall', taper: .012 },
    mohawk: { mask: top, offset: () => .006, flow: 'fall', taper: .01 },
    afro: { faces: wide, mask: () => true, offset: (p, crown) => (.075 + .045 * crown) * (1 + .1 * lump(p, 70)), flow: 'fall', taper: .03 },
    hightop: { mask: top, offset: (p) => .01 + .05 * smooth(p.y, 3.34, 3.42), flow: 'fall', taper: .012,
      warp: (p, _n, crown) => { p.y += .09 * smooth(p.y, 3.36, 3.46) * crown; p.y = Math.min(p.y, 3.66) } },
    cornrows: { mask: top, offset: (p) => .006 + .007 * Math.pow(Math.abs(Math.sin(p.x * 52)), .6), flow: 'back', taper: .01 },
  }
  for (const [cut, spec] of Object.entries(cuts) as [typeof SCULPTED_CUTS[number], typeof cuts[keyof typeof cuts]][]) {
    const selected = (spec.faces ?? smoothScalp).filter(spec.mask)
    const geometry = shellGeometry(selected, position, normal, spec)
    add(geometry, `groom-${cut}-base`, cut, cut === 'buzz' ? buzzMaterial : hairMaterial)
    // The fade's clipper-short sides and back under the longer top.
    if (cut === 'fade') add(shellGeometry(smoothScalp, position, normal, { mask: () => true, offset: () => .005, flow: 'fall', taper: .01 }), `groom-fade-sides`, cut, buzzMaterial)
    if (cut === 'spiky' || cut === 'mohawk') add(spikes(selected, position, normal, cut), `groom-${cut}-spikes`, cut, hairMaterial)
  }
  // Facial: subsets of the beard overlay (exact head vertices, as the beard).
  const facial: Record<typeof SCULPTED_FACIAL[number], (p: THREE.Vector3) => boolean> = {
    goatee: (p) => Math.abs(p.x) < .052 && (p.y < 3.075 || (p.y > 3.135 && p.y < 3.16 && Math.abs(p.x) < .06)),
    moustache: (p) => p.y > 3.128 && p.y < 3.168 && Math.abs(p.x) < .066,
  }
  // The beard overlay leaves the upper lip clear; the moustache grows there, from the whole face.
  const lip = faces.filter(({center:p,normal:n}) => p.z > .07 && n.z > .25 && p.y > 3.128 && p.y < 3.168 && Math.abs(p.x) < .062)
  for (const [style, keep] of Object.entries(facial) as [typeof SCULPTED_FACIAL[number], (p: THREE.Vector3) => boolean][]) {
    const selected = style === 'moustache' ? lip : beard.filter(face => keep(face.center))
    const vertices: number[] = [], mapped = new Map<number, number>(), indices: number[] = [], points: number[] = [], normals: number[] = [], uv: number[] = []
    for (const face of selected) for (const v of face.vertices) {
      if (!mapped.has(v)) { mapped.set(v, vertices.length); vertices.push(v) }
      indices.push(mapped.get(v)!)
    }
    for (const v of vertices) {
      const p = new THREE.Vector3().fromBufferAttribute(position, v), n = new THREE.Vector3().fromBufferAttribute(normal, v)
      points.push(...p.addScaledVector(n, .0045).toArray()); normals.push(...n.toArray())
      uv.push((position.getX(v) + .18) / .36, (position.getY(v) - 2.97) / .23)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geometry.setIndex(indices)
    if (selected.length) add(geometry, `groom-${style}-base`, style, beardMaterial, vertices)
  }
}

/** A sculpted shell over `selected` scalp faces: offset along normals, tapered to the edge, warped, groove UVs. */
function shellGeometry(selected: Face[], position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, normal: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, spec: Sculpt) {
  const vertices: number[] = [], mapped = new Map<number, number>(), indices: number[] = []
  for (const face of selected) for (const v of face.vertices) {
    if (!mapped.has(v)) { mapped.set(v, vertices.length); vertices.push(v) }
    indices.push(mapped.get(v)!)
  }
  // Edge vertices of the selection (edges used by one face): the hairline. The head mesh splits
  // vertices along its texture seams, so edges are matched by position: a seam is not a hairline
  // (counting it faded and flattened the hair in a band across the scalp).
  const weldKey = (v: number) => { const i = vertices[v]; return `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}` }
  const welded = new Map<string, number>(), wid = vertices.map((_, v) => { const k = weldKey(v); if (!welded.has(k)) welded.set(k, v); return welded.get(k)! })
  const uses = new Map<string, number>()
  for (let i = 0; i < indices.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = wid[indices[i + k]], b = wid[indices[i + (k + 1) % 3]], key = a < b ? `${a}_${b}` : `${b}_${a}`
    uses.set(key, (uses.get(key) ?? 0) + 1)
  }
  const edge: THREE.Vector3[] = []
  for (const [key, count] of uses) if (count === 1) for (const v of key.split('_')) edge.push(new THREE.Vector3().fromBufferAttribute(position, vertices[Number(v)]))
  const points: number[] = [], uv: number[] = [], colour: number[] = []
  for (const v of vertices) {
    const p = new THREE.Vector3().fromBufferAttribute(position, v), n = new THREE.Vector3().fromBufferAttribute(normal, v)
    const crown = smooth(p.y, 3.31, 3.47)
    let near = Infinity
    for (const e of edge) near = Math.min(near, e.distanceToSquared(p))
    const fade = smooth(Math.sqrt(near), 0, spec.taper)
    colour.push(1, 1, 1, smooth(Math.sqrt(near), 0, .012))
    const at = p.clone()
    p.addScaledVector(n, .0035 + (spec.offset(at, crown) - .0035) * fade)
    spec.warp?.(p, n, crown * fade)
    points.push(...p.toArray())
    // Grooves follow the flow: around-the-head longitude for falling hair, front-to-back for swept.
    const centre = new THREE.Vector3(0, 3.3, -.01), d = at.clone().sub(centre)
    if (spec.flow === 'fall') uv.push(Math.atan2(d.x, d.z) / (Math.PI * 2) * 6, d.y * 6)
    else uv.push(d.x * 7, Math.atan2(d.z, d.y) / (Math.PI * 2) * 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** Clumped spikes: cones from scalp points, up and slightly back (spiky: all over the top; mohawk: a tall centre crest). */
function spikes(selected: Face[], position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, normal: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, cut: 'spiky' | 'mohawk') {
  const roots = selected.filter(face => cut === 'mohawk' ? Math.abs(face.center.x) < .03 && face.center.y > 3.3 : face.center.y > 3.33)
  const step = Math.max(1, Math.floor(roots.length / (cut === 'mohawk' ? 22 : 40)))
  const points: number[] = [], indices: number[] = [], uv: number[] = []
  const sides = 6
  for (let r = 0; r < roots.length; r += step) {
    const face = roots[r], base = face.center.clone()
    const n = face.normal.clone()
    const length = cut === 'mohawk' ? .07 + .07 * smooth(base.y, 3.3, 3.46) : .035 + .03 * smooth(base.y, 3.33, 3.47)
    const dir = cut === 'mohawk' ? n.clone().multiplyScalar(.5).add(new THREE.Vector3(0, .85, -.25)).normalize()
      : n.clone().multiplyScalar(.75).add(new THREE.Vector3(0, .35, .12)).normalize()
    const radius = cut === 'mohawk' ? .016 : .014
    base.addScaledVector(n, cut === 'mohawk' ? .004 : .016)
    const tangent = new THREE.Vector3(1, 0, 0).cross(dir).normalize(), bitangent = dir.clone().cross(tangent).normalize()
    const start = points.length / 3
    for (let i = 0; i < sides; i++) {
      const a = i / sides * Math.PI * 2
      points.push(...base.clone().addScaledVector(tangent, Math.cos(a) * radius).addScaledVector(bitangent, Math.sin(a) * radius).toArray())
      uv.push(i / sides, 0)
    }
    points.push(...base.clone().addScaledVector(dir, length).toArray()); uv.push(.5, 1)
    for (let i = 0; i < sides; i++) indices.push(start + i, start + (i + 1) % sides, start + sides)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(points.length / 3 * 4).fill(1), 4))
  geometry.setIndex(indices); geometry.computeVertexNormals()
  return geometry
}
