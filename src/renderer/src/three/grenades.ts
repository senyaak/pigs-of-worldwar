// Grenades, DRAWN — the weapon's own model on each one, and the smoke behind
// it.
//
// Where they are, what they bounce off and what a blast catches is the
// engine's (`lib/game/lobs.ts`); this file owns meshes. It used to own the
// flight as well, which meant a grenade could not be thrown anywhere a scene
// graph was not.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { LobShot } from '../../../lib/game/snapshot'
import type { Point } from '../../../lib/game/pose'
import { WEAPON_TABLE, weaponModelName } from '../../../lib/game/weapons'
import { projectileModel } from '../../../lib/game/ammo'
import { isLobbed, isPlanted, lobOf } from '../../../lib/game/grenade'
import { drawsNothing } from '../../../lib/game/droplet'
import { createLobArt } from './lobArt'
import { createLobMeshes } from './lobMeshes'
import { NOSE_AXIS } from './noseAlong'
import { fuseOf, seatLob } from './lobSeat'
import { createFuseFlames } from './fuse'
import { fuseSeat } from '../../../lib/game/fuse'
import { createDropletFlames } from './dropletFlames'
import type { DrawnFlame } from './dropletFlames'
import { FlameCue, flameCue } from '../../../lib/game/dropletFlame'
import { createTrailArt } from './trailArt'
import { trailOf } from '../../../lib/game/trailMap'
import { fromExeY } from '../../../lib/game/terrain'

/** A PLANTED charge as it was last drawn — which is a thing about the mesh and
 * not about the rules, so this is the only place it can be asked. */
export interface DrawnCharge {
  /** Where its FUSE points, a unit vector in game space: (0, −1, 0) is straight
   * up, since up is −Y. */
  fuse: Point
  /** The world y of its LOWEST corner — what has to be the ground under it. */
  base: number
}

/** A lob's mesh as it was last drawn: the model's name, off the node itself,
 * where the node stands, where its model −y (a rocket's nose,
 * three/noseAlong.ts) and its own +x point, all in the root's game space, and
 * the extent of its geometry in MODEL units — which tells two models of one
 * name apart, as the map's `WE_ROLL` and the hand's are (lib/game/ammo.ts). */
export interface DrawnLob {
  name: string
  at: Point
  nose: Point
  side: Point
  box: { min: Point; max: Point }
}

export interface GrenadeArt {
  /** Show exactly these, and lay their smoke. Once a frame. */
  /** `where` is where to DRAW one — between the last two steps
   * (three/tween.ts); the lob's own x/y/z is where the rules have it. */
  draw(live: readonly LobShot[], delta: number, where: (shot: LobShot) => Point): void
  /** How every planted charge is standing, as of the last frame — a spec cannot
   * look at it, and "standing" is not something the engine's list knows. */
  charges(): DrawnCharge[]
  /** How many puffs the trails have up (lib/game/trail.ts). */
  trail(): number
  /** …and how many fuses are alight: one per planted charge with its flame up
   * (three/fuse.ts). */
  burning(): number
  /** Where each of those flames stands, in the root's game space: 0x3C over the
   * charge (lib/game/fuse.ts, `fuseSeat`). What a spec aims at to look at the
   * canvas beside it. */
  fuseFlames(): Point[]
  /** Every particle of the fire-rain droplets' flames as last laid out
   * (three/dropletFlames.ts): all a droplet is on screen. */
  dropletFlames(): readonly DrawnFlame[]
  /** Lay those flames out as they are, or as if none were up, until the next
   * `draw` — a paint check's with and without over one frozen frame. */
  paintDropletFlames(live: boolean): void
  /** Every lob's mesh on the scene — what a spec reads to know WHICH model is
   * drawn, since the engine's list only knows the skill. */
  drawn(): DrawnLob[]
  /** Take every lob's mesh off the picture, or put it back, until the next
   * `draw` — a paint check's with and without over one frozen frame. */
  show(visible: boolean): void
  clear(): void
  dispose(): void
}

/**
 * **Every model a lob flies as out of the HAND's archive** — each lobbed skill
 * with no projectile model of its own wired yet (lib/game/ammo.ts), TNT's
 * `WE_TNT` among them — asked for the moment the art is made.
 *
 * The exe's model builder 0x45E3A0 stores a projectile's model at `[obj+0x58]`
 * (0x45E412) and the frame's draw shows it with no other test, so a charge is
 * drawn from the frame it appears (`weapons/laid-mine-draw.md`). Asked for on the first draw instead, the load
 * went over IPC while that frame drew nothing, and on a busy machine nothing
 * for a good while after (#481). The map's models need none of this: they come
 * with the map (`SPAWNED_MODELS`).
 */
const HELD_LOB_MODELS = [
  ...new Set(
    [...WEAPON_TABLE.keys()]
      .filter((skill) => isLobbed(skill) && projectileModel(skill) === null)
      .flatMap((skill) => weaponModelName(skill) ?? [])
  )
]

/** The model's own +x, read back off a drawn lob with its −y (`drawn`).
 * Scratch, reused: reading the meshes must not allocate once a frame. */
const SIDE_AXIS = new THREE.Vector3(1, 0, 0)
const nose = new THREE.Vector3()
const side = new THREE.Vector3()

export function createGrenadeArt(
  root: THREE.Object3D,
  /** A fresh mesh of one of the MAP's models by name — where the engine's own
   * spawned art lives (lib/game/ammo.ts). The bazooka's rocket is `WE_BAZZ` and
   * it is not in `Chars/WEAPONS.MAD` at all, so without this a fired rocket had
   * nothing to be drawn as. */
  spawn?: (name: string) => THREE.Mesh | null
): GrenadeArt {
  const art = createLobArt()
  for (const name of HELD_LOB_MODELS) art.want(name)
  /** How the planted ones came out this frame — rebuilt every draw, since the
   * meshes are a pool and there is nothing to keep. */
  const standing: DrawnCharge[] = []
  /** The smoke behind each one: the trail effect its kind carries — a
   * grenade's 0x15 from its constructor, a shell's 0x14 from the update, and
   * so on (lib/game/trailMap.ts) — born with it or on its second counted
   * frame, and fading a few frames after it (lib/game/trailHang.ts). */
  const trails = createTrailArt(root)
  /** A planted charge's fuse, which burns rather than trails (lib/game/fuse.ts). */
  const flames = createFuseFlames(root)
  /** …and a fire-rain droplet's flame, effect 0x23, which is all of it that is
   * drawn (lib/game/dropletFlame.ts). */
  const droplets = createDropletFlames(root)
  /** Where each charge's flame stands this frame (lib/game/fuse.ts, `fuseSeat`),
   * off the point being drawn. */
  const alight = new Map<number, Point>()

  /** A fresh mesh of what flies for this skill. A projectile model the name
   * table gives comes off the MAP's archive and nowhere else, as the engine's
   * model builder takes it (0x45E3A0 → 0x4A6D00, lib/game/ammo.ts): a map
   * without it draws nothing, never the hand's copy of the same name. A skill
   * with none read yet still flies as what was in the hand, out of the weapon
   * archive — and the map's if that has never heard of the name: `take` caches
   * its miss, so this asks WEAPONS.MAD once and the map after. */
  const flying = (skill: number | null): THREE.Mesh | null => {
    const own = projectileModel(skill)
    if (own !== null) return spawn?.(own) ?? null
    const held = weaponModelName(skill)
    if (!held) return null
    return art.take(held) ?? spawn?.(held) ?? null
  }

  /** The mesh on the scene for each live lob (three/lobMeshes.ts). */
  const meshes = createLobMeshes(root, flying, (mesh) => art.release(mesh))

  return {
    draw(live, delta, where) {
      const drawing = meshes.sync(live)
      standing.length = 0
      alight.clear()
      for (let i = 0; i < live.length; i++) {
        const shot = live[i]
        // What FLIES is not always what was in the hand — a bazooka's rocket is
        // `WE_BAZZ` and the launcher stays with the pig (lib/game/ammo.ts).
        const mesh = drawing[i]
        if (!mesh) continue
        mesh.visible = true
        const at = where(shot)
        // Its pose, its stand and its lift (three/lobSeat.ts).
        const lift = seatLob(mesh, shot, at)
        if (isPlanted(shot.skill)) {
          standing.push({ fuse: fuseOf(mesh), base: mesh.position.y + lift })
          // …and its flame stands 0x3C over the charge's own position, where
          // the exe hangs effect 0x1D (`effects/fuse.md`, 0x432447): off the
          // rules' point as it is drawn, never off the mesh, which is the art's.
          const row = lobOf(shot.skill)
          if (row !== null) alight.set(shot.id, fuseSeat(at, row.kind))
          else console.warn(`grenades: a planted lob of skill ${shot.skill} has no row`)
        }
        // Nothing special for a SINKING one: open water is a hole in the ground,
        // so it is seen going down until it passes under the water grid
        // (three/waterGrid.ts), which hides what lies deeper than it.
      }
      // The trail follows what is still up; anything gone stops laying and its
      // last few fade out on their own. Keyed by the lob itself, and laid at the
      // point being DRAWN or the puffs would come off a stepping position. A
      // planted charge has its flame instead, off the seat worked out above —
      // which is why this is the end of the frame and not the top of it.
      for (const shot of live) {
        if (isPlanted(shot.skill)) continue
        // …and the trail its kind carries, or none (lib/game/trailMap.ts):
        // the grenade family's 0x15, the shells' and the bazooka's 0x14, the
        // airburst's children's 0x17; none for the GAS SHELL, kind 4.
        // A fire-rain DROPLET lays none: the arm that makes it hangs its flame
        // and nothing else (lib/game/droplet.ts, `drawsNothing`), on its centre
        // as it is drawn — until water douses it, which finishes the flame at
        // once (lib/game/dropletFlame.ts, `flameCue`).
        const cue = flameCue(shot)
        if (cue === FlameCue.Burns) droplets.follow(shot.id, where(shot))
        else if (cue === FlameCue.Doused) droplets.douse(shot.id)
        const row = lobOf(shot.skill)
        if (row === null || drawsNothing(row.kind)) continue
        const hang = trailOf(row.kind)
        if (hang !== null) trails.follow(shot.id, where(shot), hang, row.arming)
      }
      trails.update(delta)
      for (const [id, seat] of alight) flames.follow(id, seat)
      flames.update(delta)
      droplets.update(delta)
    },
    charges: () => standing,
    trail: () => trails.live(),
    burning: () => flames.burning(),
    fuseFlames: () => [...alight.values()],
    dropletFlames: () => droplets.drawn(),
    paintDropletFlames: (live) => droplets.paint(live),
    drawn: () =>
      meshes.all().flatMap((mesh) => {
        // Shared geometry, so it is measured once and kept.
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
        const extent = mesh.geometry.boundingBox
        if (!extent) return []
        nose.copy(NOSE_AXIS).applyQuaternion(mesh.quaternion)
        side.copy(SIDE_AXIS).applyQuaternion(mesh.quaternion)
        const { min, max } = extent
        return [
          {
            name: mesh.name,
            at: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
            nose: { x: nose.x, y: nose.y, z: nose.z },
            side: { x: side.x, y: side.y, z: side.z },
            box: { min: { x: min.x, y: min.y, z: min.z }, max: { x: max.x, y: max.y, z: max.z } }
          }
        ]
      }),
    show(visible) {
      for (const mesh of meshes.all()) mesh.visible = visible
    },
    clear() {
      trails.clear()
      flames.clear()
      droplets.clear()
      meshes.clear()
    },
    dispose() {
      trails.dispose()
      flames.dispose()
      droplets.dispose()
      meshes.clear()
      art.dispose()
    }
  }
}
