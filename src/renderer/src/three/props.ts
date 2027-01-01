// The map's placed objects — the .POG list drawn on the ground.
//
// Game space, Y-down, like everything else under the battle's converted
// root: the reader hands over x and z in the game's own convention and y as
// an ELEVATION, so the one conversion here is negating y.
//
// Geometry and materials are built once per distinct model and shared by
// every record that names it — a map is 148 objects on CAMP and 370 on
// TESTER, but only a couple of dozen models.

import * as THREE from 'three'
import type { MapObject, MapProp } from '../api'
import { FADE_ORDER } from './addedOrder'
import { sharingAPlane } from './coplanar'
import { buildModelGeometry, buildTextureMaterials, disposeMesh } from './modelMesh'
import { createPlaneLift } from './planeLift'
import { signBoardLooks } from './signBoards'
import { createSortList } from './sortList'
import type { SortList } from './sortList'
import { asDrawn } from '../../../lib/game/buildingSets'
import { isFishRecord } from '../../../lib/game/animals'
import type { PropPose } from '../../../lib/game/propBody'
import { tiltRadians } from '../../../lib/game/ramps'
import { recordTurn } from '../../../lib/game/recordTurn'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { HEIGHT_SCALE } from '../../../lib/game/terrain'

/**
 * How solid a wall the view has to see through stays.
 *
 * The remake's own number, like the camera swing next door (lib/game/sightline.ts):
 * enough of the wall left to read as a wall, little enough to see a pig through it.
 *
 * It was 0.25 and play said that is not a fade: "стены должны не пропадать, а
 * становиться полупрозрачными" — a quarter of a wall standing over the ground it
 * matches in colour reads as no wall at all. Half was the answer to that, and
 * play has now asked for a step the other way — "прозрачность ещё как-то мало,
 * надо побольше" — so **0.4**, one step and not a jump back to the value that
 * was already refused.
 *
 * Most of what play was seeing was NOT this number, though: only the piece one
 * ray happened to skewer faded at all, so the wall went see-through level with
 * the pig's head and stayed solid level with his feet
 * (`crossedTowards`, lib/game/seeThrough.ts). Move this in play, not by
 * reasoning.
 */
const SEE_THROUGH = 0.4

/** The vertical the yaw turns about, and the axis a tilted piece turns about. */
const UP = new THREE.Vector3(0, 1, 0)
const OWN_Z = new THREE.Vector3(0, 0, 1)

/**
 * Where the fade draws in the transparent queue: every faded record's DEPTH
 * MASK first, then every faded record's art, after everything else that
 * blends, so that a flake or a mark behind it shows through it as the ground
 * does (three/addedOrder.ts).
 */
const FADE_MASK_ORDER = FADE_ORDER
const FADE_ART_ORDER = FADE_MASK_ORDER + 1

export interface MapProps {
  /** Add to the battle's game-space root; not converted on its own. */
  group: THREE.Group
  /** Every art drawn as a prop, in the order the original made the objects: the
   * records in the file's order (objects/load-order.md), then whatever the
   * battle makes. A module that stands a prop of its own files it here
   * (three/sortList.ts). */
  sorted: Pick<SortList, 'file' | 'fileOn' | 'remove'>
  /** Set when each prop is drawn in one view. Before every view
   * (three/sortList.ts, `orderEachView`). */
  order(camera: THREE.Camera): void
  /** Records that got geometry. The rest are the `*_ME` spawn markers,
   * which have no model in the map's archive. */
  placed: number
  /** Take one record's art off the map — a crate that has been collected.
   * The geometry is shared with every other record of that model, so only
   * the mesh goes. */
  take(id: number): void
  /** Whether one record's art is on the map at all — false while the map
   * SCRIPT is still holding it back (lib/game/script.ts). */
  show(id: number, visible: boolean): void
  /** Whether it is on the map right NOW: taken records are gone and held-back
   * ones are hidden. What the dashboard's map asks before drawing a crate's
   * blip, since the original's blip belongs to the OBJECT and dies with it
   * (lib/game/scanner.ts). */
  drawn(id: number): boolean
  /** Move one record's art up or down, game space. What a crate coming down
   * under a canopy needs, and nothing else uses. */
  raise(id: number, y: number): void
  /** Move and turn one record's art, game space: a breakable knocked loose or a
   * machine turning where it stands, whose model is its body's, centre and turn both
   * (lib/game/wokenPieces.ts, lib/game/turningPieces.ts). */
  pose(id: number, at: PropPose): void
  /** Where a record's art was last put, `raise` aside, or null if it got none. */
  restingY(id: number): number | null
  /** One record's mesh, for hanging something on — a canopy over a crate on
   * its way down, and nothing else so far. */
  meshOf(id: number): THREE.Object3D | null
  /** Every record drawn right now wearing one of these models (upper case),
   * where its mesh stands — the centre of its box, game space. What lays the
   * pickups' shadows (three/battle/shadows.ts). */
  wearing(models: ReadonlySet<string>): { id: number; name: string; x: number; y: number; z: number }[]
  /**
   * A FRESH mesh of one of the map's models by name, for something the engine
   * spawns rather than something a record places — a mine on the ground is
   * `WE_APMIN` out of this same archive (lib/game/ammo.ts).
   *
   * The geometry and the materials are the shared ones, so this costs a mesh.
   * It is NOT added to the group: the caller owns where it goes and when it goes
   * away. Null when the map's archive has no such model.
   */
  spawn(name: string): THREE.Mesh | null
  /**
   * Stand a record that no map placed — a crate the script has just MADE
   * (lib/game/scriptDrop.ts) — at `at`, game space, the centre of its box, turned
   * as its body is.
   * From then on it is a record like the rest: `take` removes it, `drawn`
   * answers for it. Nothing is stood when the archive has no such model.
   */
  add(id: number, name: string, at: PropPose): void
  /**
   * **Fade exactly these records, and put every other one back solid.**
   *
   * Play: "здание не просвечивает когда свинья внутри." WHICH records are in the
   * way is the engine's answer (lib/game/seeThrough.ts); this is the art half.
   * Once a frame, while the patch `seeThrough` is on (lib/game/patches.ts).
   */
  fade(ids: readonly number[]): void
  /** How many are faded right now — what a spec can ask, since transparency is
   * not something markup can see. */
  faded(): number
  dispose(): void
}

export function buildMapProps(objects: MapObject[], props: MapProp[]): MapProps {
  const group = new THREE.Group()
  const sorted = createSortList()
  /** Who covers whom where two records share a plane (three/planeLift.ts). */
  const lift = createPlaneLift()
  const built = new Map<string, { geometry: THREE.BufferGeometry; materials: THREE.Material[] }>()
  /** Which entry of `built` a record is drawn with, when it is not its model's
   * own: a proving-ground signpost wears a board of its own (three/signBoards.ts). */
  const lookById = new Map<number, string>()
  for (const prop of props) {
    // As the original draws it: a building set without its see-through faces,
    // the corner stones (lib/game/buildingSets.ts).
    const model = asDrawn(prop.name, prop.model, prop.textures)
    const look = {
      // Each in its OWN archive's textures: a face group's texture index is a
      // place in the .mtd the model was read with, and the proving ground
      // draws out of four of them (main/provingGround.ts).
      geometry: buildModelGeometry(model, prop.textures),
      // **UNLIT, and `modelMesh.ts` says why in full**: half of what a prop's
      // NO2 holds is not normals but fragments of the game's own machine code,
      // and a quad's normal indices are its vertex indices, so the faces point
      // straight into it. The original cannot be lighting props off that. This
      // puts them on the same footing as the ground, which has always been unlit
      // because the art carries its own light.
      materials: buildTextureMaterials(model, prop.textures, { lit: false })
    }
    built.set(prop.name, look)
    for (const [id, worn] of signBoardLooks(prop, look)) {
      const key = `${prop.name}#${id}`
      built.set(key, worn)
      lookById.set(id, key)
    }
  }
  /** The entry of `built` that draws this record. */
  const lookOf = (id: number, name: string): string => lookById.get(id) ?? name

  /**
   * A see-through copy of each model's materials, made on demand.
   *
   * Cloning rather than turning the shared originals transparent: every record of
   * a model shares one material array, so the house's near wall and its far wall
   * are the same object and fading one would fade the lot. A clone shares its
   * TEXTURE (three copies the map by reference), so this costs a material and not
   * an upload.
   *
   * `depthWrite` off, or a faded wall would still hide the pig behind it — the
   * whole point of the fade — and the pig is drawn in its own pass anyway.
   *
   * **THE FADE IS ONE LAYER, HOWEVER MUCH STANDS IN THE WAY.** Play: "когда
   * деревья перекрывают — текстуры становятся полупрозрачными, но их очень
   * много и свина всёравно не видно" — three crowns at 0.4 each leave 0.6³ ≈
   * a fifth of him, and a single crown is itself a fistful of crossed quads
   * doing the same. So the blend must not STACK, and the way it does not is a
   * depth prepass: while a record is faded a twin mesh draws first writing
   * DEPTH ONLY (`maskOf` below — no colour, same alpha test so the keyed
   * texels stay holes), and the art then draws with `EqualDepth`, which lets
   * through exactly the nearest faded fragment on each pixel and nothing
   * behind it. One blend of SEE_THROUGH everywhere, one tree deep or five.
   */
  const ghosts = new Map<string, THREE.Material[]>()
  const ghostOf = (name: string): THREE.Material[] | null => {
    const solid = built.get(name)
    if (!solid) return null
    const had = ghosts.get(name)
    if (had) return had
    const made = solid.materials.map((one) => {
      const copy = one.clone()
      copy.transparent = true
      copy.opacity = SEE_THROUGH
      copy.depthWrite = false
      // Only the fragment the mask pass put in the depth buffer — the nearest
      // faded one — gets to blend. See the one-layer note above.
      copy.depthFunc = THREE.EqualDepth
      // **AND THE ALPHA TEST HAS TO COME DOWN WITH IT**, or the fade is not a
      // fade at all — it is the thing vanishing. Play: "снова пропадает вместо
      // полупрозрачности", of a dummy, a tree, a bridge and a coil of wire, all
      // at once. Props were built with `alphaTest: 0.5` then (the exe's 8/255
      // since #353, three/modelMesh.ts) to punch the keyed texels out, and the
      // shader discards a fragment whose FINAL alpha is under it — texel alpha
      // times this opacity. At 0.5 that was exactly on the line and squeaked
      // through; the moment the fade went to 0.4 every fragment of every faded
      // prop was discarded.
      //
      // Half the fade: a keyed texel is alpha 0 and still cut, and the solid
      // body of the model survives at whatever opacity is asked for.
      if ('alphaTest' in copy) copy.alphaTest = SEE_THROUGH / 2
      return copy
    })
    ghosts.set(name, made)
    return made
  }

  /**
   * The DEPTH-ONLY twin of the ghost: what the fade's first pass draws, so the
   * second has a nearest-fragment to be equal to. A clone of the ghost keeps
   * the texture and the lowered alpha test — a leaf's keyed texels must not
   * write depth either — with the colour turned off and the depth turned on.
   */
  const masks = new Map<string, THREE.Material[]>()
  const maskOf = (name: string): THREE.Material[] | null => {
    const ghost = ghostOf(name)
    if (!ghost) return null
    const had = masks.get(name)
    if (had) return had
    const made = ghost.map((one) => {
      const copy = one.clone()
      copy.colorWrite = false
      copy.depthWrite = true
      copy.depthFunc = THREE.LessEqualDepth
      return copy
    })
    masks.set(name, made)
    return made
  }
  /** Each faded record's mask mesh, made once and switched with the fade. */
  const maskById = new Map<number, THREE.Mesh>()

  /** Which records are faded as of the last `fade` call. */
  const dim = new Set<number>()

  let placed = 0
  /** Every placed mesh by its record's id, so one can be taken away again. */
  const byId = new Map<number, THREE.Mesh>()
  /** …and where each one belongs, so a crate that came down under a canopy
   * can be set back on its own spot. */
  const restingY = new Map<number, number>()
  for (const object of objects) {
    // A FISH record is where a fish leaps from, never a thing standing there:
    // the fish are drawn by three/animalArt.ts while they leap (lib/game/animals.ts).
    if (isFishRecord(object.name)) continue
    const model = built.get(lookOf(object.id, object.name))
    if (!model) continue
    const mesh = new THREE.Mesh(model.geometry, model.materials)
    mesh.name = object.name
    byId.set(object.id, mesh)
    // Stored y is an ELEVATION in the PMG's own height space, so it rides
    // HEIGHT_SCALE exactly as the ground does; game space is Y-down, hence
    // the negation.
    mesh.position.set(object.x, -object.y * HEIGHT_SCALE, object.z)
    restingY.set(object.id, mesh.position.y)
    // The yaw is about the vertical and outside everything else, by the
    // record's class (lib/game/recordTurn.ts, the box's own turn); a tilted
    // piece is then turned about its OWN z, lifting its +x (lib/game/ramps.ts,
    // 0x4AAD65, drawn through 0x45E110). Game space is Y-down, so the lift is
    // a negative turn here.
    mesh.quaternion.setFromAxisAngle(UP, recordTurn(object))
    const tilt = tiltRadians(object)
    if (tilt !== 0) mesh.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(OWN_Z, -tilt))
    // A VTX unit is half a world unit (lib/game/scale.ts). The record's
    // position is already the world's, so the scale goes on the mesh alone
    // and a prop shrinks about its own origin — which the POG puts at the
    // model's CENTRE, so it stays where it was placed.
    mesh.scale.setScalar(MODEL_SCALE)
    // **WHEN IT IS DRAWN SAYS WHICH OF TWO FACES IN ONE PLANE SHOWS**, and the
    // original's sort list says when (three/sortList.ts). Records do have such
    // faces turned the same way: a bridge's sections, a windmill's two sails, a
    // house's wall and its roof (docs/facts/prop-order.md). Left to three's own
    // opaque sort, which falls back to each model's distance, the winner would
    // flip as the camera moves. Play: "дом имеет мерцающие текстуры."
    sorted.file(mesh)
    group.add(mesh)
    placed++
  }
  const records = [...byId.values()]
  for (const [one, other] of sharingAPlane(records)) lift.tie(records[one], records[other])

  return {
    group,
    sorted,
    order(camera) {
      sorted.order(camera)
      lift.settle()
      // A faded record is in the transparent queue, after its depth mask.
      for (const id of dim) {
        const mesh = byId.get(id)
        if (mesh) mesh.renderOrder = FADE_ART_ORDER
      }
    },
    placed,
    take(id) {
      const mesh = byId.get(id)
      if (!mesh) return
      group.remove(mesh)
      sorted.remove(mesh)
      lift.remove(mesh)
      byId.delete(id)
    },
    show(id, visible) {
      const mesh = byId.get(id)
      if (mesh) mesh.visible = visible
    },
    drawn: (id) => byId.get(id)?.visible === true,
    raise(id, y) {
      const mesh = byId.get(id)
      if (mesh) mesh.position.y = y
    },
    pose(id, at) {
      const mesh = byId.get(id)
      if (!mesh) return
      mesh.position.set(at.x, at.y, at.z)
      mesh.quaternion.set(at.turn.x, at.turn.y, at.turn.z, at.turn.w)
      restingY.set(id, at.y)
    },
    restingY: (id) => restingY.get(id) ?? null,
    meshOf: (id) => byId.get(id) ?? null,
    wearing(models) {
      const out: { id: number; name: string; x: number; y: number; z: number }[] = []
      for (const [id, mesh] of byId) {
        if (!mesh.visible || !models.has(mesh.name.toUpperCase())) continue
        out.push({ id, name: mesh.name, x: mesh.position.x, y: mesh.position.y, z: mesh.position.z })
      }
      return out
    },
    add(id, name, at) {
      const model = built.get(name)
      if (!model) return
      const mesh = new THREE.Mesh(model.geometry, model.materials)
      mesh.name = name
      mesh.position.set(at.x, at.y, at.z)
      mesh.quaternion.set(at.turn.x, at.turn.y, at.turn.z, at.turn.w)
      mesh.scale.setScalar(MODEL_SCALE)
      // After every record, and after what was made before it (0x4A7DB0
      // appends, objects/load-order.md § So).
      sorted.file(mesh)
      byId.set(id, mesh)
      restingY.set(id, at.y)
      group.add(mesh)
    },
    spawn(name) {
      const model = built.get(name)
      if (!model) return null
      const mesh = new THREE.Mesh(model.geometry, model.materials)
      mesh.name = name
      return mesh
    },
    fade(ids) {
      const want = new Set(ids)
      for (const id of dim) {
        if (want.has(id)) continue
        const mesh = byId.get(id)
        const solid = mesh && built.get(lookOf(id, mesh.name))
        if (mesh && solid) {
          mesh.material = solid.materials
          const mask = maskById.get(id)
          if (mask) mask.visible = false
        }
      }
      for (const id of want) {
        if (dim.has(id)) continue
        const mesh = byId.get(id)
        const ghost = mesh && ghostOf(lookOf(id, mesh.name))
        if (!mesh || !ghost) continue
        mesh.material = ghost
        let mask = maskById.get(id)
        if (!mask) {
          const materials = maskOf(lookOf(id, mesh.name))
          if (materials) {
            // A child inherits the record's whole transform, so its depth is
            // the art's own to the last bit — which `EqualDepth` counts on.
            mask = new THREE.Mesh(mesh.geometry, materials)
            mask.renderOrder = FADE_MASK_ORDER
            mesh.add(mask)
            maskById.set(id, mask)
          }
        }
        if (mask) mask.visible = true
      }
      dim.clear()
      for (const id of want) dim.add(id)
    },
    faded: () => dim.size,
    dispose() {
      group.clear()
      byId.clear()
      restingY.clear()
      for (const { geometry, materials } of built.values()) disposeMesh(geometry, materials)
      // The ghosts and their masks share their maps with the originals, which
      // have just been disposed of, so only the materials go.
      for (const materials of ghosts.values()) for (const one of materials) one.dispose()
      ghosts.clear()
      for (const materials of masks.values()) for (const one of materials) one.dispose()
      masks.clear()
      maskById.clear()
      dim.clear()
    }
  }
}
