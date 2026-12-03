// 50 JETPACK, DRAWN: the pack on the rider's back, the exhaust under it, the
// puff and the pack itself once the rider lets go, and the rocket's smoke
// behind it.
//
// What the exe draws, and when (`weapons/jetpack.md`, `effects/jetpack-exhaust.md`
// in the disasm repo):
//
// - while a pig holds 50 its back slot `[pig+0x5C]` is 0x19, `RPACK` out of
//   `Chars/WEAPONS.MAD` on the spine (0x4702E9; three/heldWeapon.ts, `SPINE`),
//   and through the ride that IS the pack's picture — the flying pack is not
//   drawn (`[+0x30] = 0`, 0x432557);
// - the exhaust, effects 0x21 and 0x22, hangs off the flying pack
//   (lib/game/packSmoke.ts);
// - letting go: the canopy takes the back slot (0x4716C0 writes 0x18), the
//   puff goes up (effect 6, 0x435C7F), the pack is drawn on its own (0x435DE9)
//   as row 435's `RPACK` out of the MAP's archive, nose along its flight like
//   any rocket (row 47's +0x26 is 1, `weapons/fire/projectile-pose.md`), and it
//   trails the rocket's smoke, effect 0x14 (0x435E1B; lib/game/trail.ts).
//
// The rules are the engine's and pure; this file owns meshes and sprites.
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { EXE_FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { BattleSnapshot, FlightShot } from '../../../lib/game/snapshot'
import type { Point } from '../../../lib/game/pose'
import { PilotPhase } from '../../../lib/game/jetpack'
import { MOTE_DEAD, advancePackSmoke, allMotes, beginPackSmoke, letGoPuff, moteSize } from '../../../lib/game/packSmoke'
import { ROCKET_TRAIL } from '../../../lib/game/trail'
import { SKILL } from '../../../lib/game/skills'
import { SPINE, createHeldWeapons } from './heldWeapon'
import { createLobTrails } from './lobTrail'
import { createRocketArt } from './rocketArt'
import type { DrawnRocket } from './rocketArt'
import type { Squad } from './squad'

/** What the pig wears on its back while it holds 50 (`[pig+0x5C]` = 0x19, the
 * 25th model of `Chars/WEAPONS.MAD`, `weapons/hand-models.md`). */
export const WORN_PACK = 'RPACK'

/** The flying pack's id among the rocket meshes and the trails: there is only
 * ever one pack, and it is not a shot, so it takes an id no shot has. */
const PACK_ID = -47

/**
 * How big one particle is drawn, world units per unit of the setter's size law
 * (`moteSize`). The remake's own, like every particle size here: the art the
 * exe draws them with (`expltims.mad`) is not traced (three/lobTrail.ts says the
 * same). At this, an exhaust puff is born about 45 across against a pig of 320.
 */
const MOTE_UNIT = 2.25

/** How solid one is at birth, fading to nothing at the end of its life — the
 * remake's own, as three/lobTrail.ts's `PUFF_ALPHA` is: the exe draws these
 * additive, and its (5,5,5) smoke would be nothing on a bright sky. */
const MOTE_ALPHA = 0.7

/** Which of its pictures a paint check takes off and puts back. */
export enum JetpackPart {
  /** The pack on the back. */
  Worn = 'worn',
  /** The exhaust's and the puff's particles. */
  Exhaust = 'exhaust',
  /** The pack flying on its own. */
  Pack = 'pack'
}

/** What a spec reads of it: the drawn nodes, game space. */
export interface DrawnJetpack {
  /** The worn pack's node, and the bone it hangs off, or null. */
  worn: { mesh: THREE.Mesh; bone: number } | null
  /** Every particle sprite up. */
  motes: THREE.Sprite[]
  /** The flying pack's mesh as drawn (three/rocketArt.ts), or null. */
  pack: DrawnRocket | null
}

export interface JetpackArt {
  /** Once a frame: the snapshot, the squad, and where the pack is DRAWN
   * between the last two steps (three/tween.ts), or null with none up. */
  draw(now: BattleSnapshot, squad: Squad, packAt: Point | null, delta: number): void
  /** A pig let go of it here: effect 6's puff, and the canopy takes its back. */
  letGo(pig: number, at: Point): void
  drawn(squad: Squad, pig: number): DrawnJetpack
  paint(part: JetpackPart, live: boolean): void
  dispose(): void
}

function buildTexture(): THREE.CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    const half = size / 2
    const fade = context.createRadialGradient(half, half, 0, half, half, half)
    fade.addColorStop(0, 'rgba(255,255,255,1)')
    fade.addColorStop(0.5, 'rgba(255,255,255,0.5)')
    fade.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = fade
    context.fillRect(0, 0, size, size)
  }
  return new THREE.CanvasTexture(canvas)
}

export function createJetpackArt(
  root: THREE.Object3D,
  /** A fresh mesh of one of the MAP's models by name (three/props.ts). */
  spawn: (name: string) => THREE.Mesh | null
): JetpackArt {
  const worn = createHeldWeapons(SPINE)
  const flying = createRocketArt(root, spawn)
  const trails = createLobTrails(root)
  const smoke = beginPackSmoke()
  const texture = buildTexture()
  const sprites: THREE.Sprite[] = []
  /** Pigs that let go while holding 50: the canopy has their back now
   * (0x4716C0), and the touchdown empties it (0x4717D0). Cleared when the
   * pig puts 50 away. */
  const bailed = new Set<number>()
  /** Where the pack is, held between exe frames; null with none up. */
  let frame: Parameters<typeof advancePackSmoke>[1] = null
  let carry = 0
  let motesShown = true

  const spriteAt = (i: number): THREE.Sprite => {
    while (sprites.length <= i) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
      )
      root.add(sprite)
      sprites.push(sprite)
    }
    return sprites[i]
  }

  const redraw = (): void => {
    const motes = allMotes(smoke)
    motes.forEach((one, i) => {
      const sprite = spriteAt(i)
      sprite.visible = motesShown
      sprite.position.set(one.x, one.y, one.z)
      sprite.scale.setScalar(Math.max(0, moteSize(one)) * MOTE_UNIT)
      const [r, g, b] = one.kind.colour
      sprite.material.color.setRGB(r / 31, g / 31, b / 31)
      sprite.material.opacity = MOTE_ALPHA * (1 - one.age / MOTE_DEAD)
    })
    for (let rest = motes.length; rest < sprites.length; rest++) sprites[rest].visible = false
  }

  return {
    draw(now, squad, packAt, delta) {
      const { pack, pilot } = now.jetpack
      // THE BACK SLOT: RPACK while 50 is out and the hand is up (the same
      // store as the hand's model, 0x4702D8..0x4702E9), and not once the
      // canopy has taken it.
      for (const soldier of squad.members) {
        const shot = now.pigs.find((one) => one.id === soldier.pig.id)
        const holds = shot !== undefined && shot.holding === SKILL.JETPACK
        if (!holds) bailed.delete(soldier.pig.id)
        const reaching = soldier.pig.id === now.acting && now.readying > 0
        const riding = pilot !== null && pilot.pig === soldier.pig.id && pilot.phase === PilotPhase.Riding
        const wearing = riding || (holds && !reaching && !bailed.has(soldier.pig.id))
        worn.show(soldier.mesh, wearing ? WORN_PACK : null)
      }
      // THE PACK ON ITS OWN, once let go: row 435's model, nose along its way.
      const loose: FlightShot | null =
        pack !== null && pack.cut && packAt !== null
          ? { id: PACK_ID, skill: SKILL.JETPACK, fuse: -1, x: packAt.x, y: packAt.y, z: packAt.z, vx: pack.vx, vy: pack.vy, vz: pack.vz }
          : null
      flying.draw(loose === null ? [] : [loose], (one) => one)
      // …and the rocket's smoke behind it.
      if (loose !== null) trails.follow(PACK_ID, loose, ROCKET_TRAIL)
      trails.update(delta)
      // THE EXHAUST, in whole exe frames off where the pack is drawn.
      frame =
        pack !== null && packAt !== null
          ? {
              at: packAt,
              launch: pack.launch,
              velocity: { x: pack.vx, y: pack.vy, z: pack.vz },
              sparking: !pack.cut
            }
          : null
      carry += delta / EXE_FRAME_SECONDS
      while (carry >= 1) {
        carry -= 1
        advancePackSmoke(smoke, frame, Math.random)
      }
      redraw()
    },
    letGo(pig, at) {
      bailed.add(pig)
      letGoPuff(smoke, at)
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
        motes: sprites.filter((one) => one.visible),
        pack: live.length > 0 ? live[0] : null
      }
    },
    paint(part, live) {
      if (part === JetpackPart.Worn) worn.paint(live)
      else if (part === JetpackPart.Pack) flying.show(live)
      else {
        motesShown = live
        redraw()
      }
    },
    dispose() {
      worn.dispose()
      flying.dispose()
      trails.dispose()
      for (const sprite of sprites) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      texture.dispose()
      sprites.length = 0
    }
  }
}
