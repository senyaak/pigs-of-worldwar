// 50 JETPACK, DRAWN: the pack on the rider's back, and the pack itself once the
// rider lets go. Its smoke is the engine's list's: the exhaust under it and the
// puff of the let-go (three/packSmokeArt.ts), and the rocket's behind it
// (three/trailArt.ts).
//
// What the exe draws, and when (`weapons/jetpack.md` in the disasm repo):
//
// - while a pig holds 50 its back slot `[pig+0x5C]` is 0x19, `RPACK` out of
//   `Chars/WEAPONS.MAD` on the spine (0x4702E9; three/heldWeapon.ts, `SPINE`),
//   and through the ride that IS the pack's picture — the flying pack is not
//   drawn (`[+0x30] = 0`, 0x432557);
// - letting go: the canopy takes the back slot (0x4716C0 writes 0x18), and the
//   pack is drawn on its own (0x435DE9) as row 435's `RPACK` out of the MAP's
//   archive, nose along its flight like any rocket (row 47's +0x26 is 1,
//   `weapons/fire/projectile-pose.md`);
// - the water putting it out (`weapons/jetpack-doused.md`): a ridden pack
//   stays undrawn, and a pack let go slides down fading (lib/game/packLook.ts).
//
// The rules are the engine's and pure; this file owns the meshes.
// Game space (Y-down), under the battle's converted root.

import type * as THREE from 'three'
import type { PaletteChange } from '../../../lib/formats/repaint'
import type { BattleSnapshot, FlightShot } from '../../../lib/game/snapshot'
import type { Point } from '../../../lib/game/pose'
import { PilotPhase } from '../../../lib/game/jetpack'
import { SOLID_ALPHA, packLook } from '../../../lib/game/packLook'
import { SKILL } from '../../../lib/game/skills'
import { SPINE, createHeldWeapons } from './heldWeapon'
import { createRocketArt } from './rocketArt'
import type { DrawnRocket } from './rocketArt'
import type { Squad } from './squad'

/** What the pig wears on its back while it holds 50 (`[pig+0x5C]` = 0x19, the
 * 25th model of `Chars/WEAPONS.MAD`, `weapons/hand-models.md`). */
export const WORN_PACK = 'RPACK'

/** The flying pack's id among the rocket meshes: there is only
 * ever one pack, and it is not a shot, so it takes an id no shot has. */
const PACK_ID = -47

/** Which of its pictures a paint check takes off and puts back. */
export enum JetpackPart {
  /** The pack on the back. */
  Worn = 'worn',
  /** The pack flying on its own. */
  Pack = 'pack'
}

/** What a spec reads of it: the drawn nodes, game space. */
export interface DrawnJetpack {
  /** The worn pack's node, and the bone it hangs off, or null. */
  worn: { mesh: THREE.Mesh; bone: number } | null
  /** The flying pack's mesh as drawn (three/rocketArt.ts), or null. */
  pack: DrawnRocket | null
}

export interface JetpackArt {
  /** Once a frame: the snapshot, the squad, and where the pack is DRAWN
   * between the last two steps (three/tween.ts), or null with none up. */
  draw(now: BattleSnapshot, squad: Squad, packAt: Point | null): void
  drawn(squad: Squad, pig: number): DrawnJetpack
  paint(part: JetpackPart, live: boolean): void
  dispose(): void
}

export function createJetpackArt(
  root: THREE.Object3D,
  /** A fresh mesh of one of the MAP's models by name (three/props.ts). */
  spawn: (name: string) => THREE.Mesh | null,
  colours: PaletteChange
): JetpackArt {
  const worn = createHeldWeapons(SPINE, colours)
  const flying = createRocketArt(root, spawn)

  return {
    draw(now, squad, packAt) {
      const { pack, pilot, bare } = now.jetpack
      // THE BACK SLOT: RPACK while 50 is out and the hand is up (the same
      // store as the hand's model, 0x4702D8..0x4702E9), and not while the
      // engine says the back is not the pack's — the canopy has it, or a dry
      // landing emptied it (lib/game/jetpack.ts `bare`).
      for (const soldier of squad.members) {
        const shot = now.pigs.find((one) => one.id === soldier.pig.id)
        const holds = shot !== undefined && shot.holding === SKILL.JETPACK
        const reaching = soldier.pig.id === now.acting && now.readying > 0
        const riding = pilot !== null && pilot.pig === soldier.pig.id && pilot.phase === PilotPhase.Riding
        const wearing = riding || (holds && !reaching && !bare.includes(soldier.pig.id))
        worn.show(soldier.mesh, wearing ? WORN_PACK : null)
      }
      const look = pack === null ? null : packLook(pack)
      // THE PACK ON ITS OWN, once let go: row 435's model, nose along its way
      // — and doused, still in the pose of its last move, the douse having
      // stilled it (0x4A9EE0), fading as it sinks.
      const loose: FlightShot | null =
        pack !== null && look !== null && look.drawn && packAt !== null
          ? { id: PACK_ID, skill: SKILL.JETPACK, fuse: -1, x: packAt.x, y: packAt.y, z: packAt.z, vx: pack.vx, vy: pack.vy, vz: pack.vz, sinking: pack.doused }
          : null
      flying.draw(loose === null ? [] : [loose], (one) => one)
      if (loose !== null && look !== null) flying.fade(PACK_ID, look.alpha / SOLID_ALPHA)
    },
    drawn(squad, pig) {
      const soldier = squad.of(pig)
      const mesh = soldier ? worn.inHand(soldier.mesh) : null
      const live = flying.drawn()
      return {
        worn:
          soldier && mesh
            ? { mesh, bone: soldier.mesh.bones.findIndex((one) => one === mesh.parent) }
            : null,
        pack: live.length > 0 ? live[0] : null
      }
    },
    paint(part, live) {
      if (part === JetpackPart.Worn) worn.paint(live)
      else flying.show(live)
    },
    dispose() {
      worn.dispose()
      flying.dispose()
    }
  }
}
